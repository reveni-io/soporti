import { setTimeout as sleep } from 'node:timers/promises'
import { getConfigValue, setConfigValue } from '../db/app-config.js'
import {
  countNotionPages,
  deleteAllNotionPages,
  deleteNotionPagesNotSeenSince,
  getIndexedPages,
  listNotionPagesWithUnreadBlocks,
  markNotionPagesSeen,
  upsertNotionPage,
} from '../db/notion-pages.js'
import { getDataSourceTitle, getPageMarkdown, isBlockReadable, listPagesByLastEdit } from './client.js'
import { findBlockSection } from './block-section.js'
import { foldIndexText } from './search.js'
import { isNotionConfigured } from './settings.js'

const STATE_KEY = 'notion_index_state'
const SYNC_INTERVAL_MS = 15 * 60 * 1000
const FULL_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000
const WATERMARK_OVERLAP_MS = 10 * 60 * 1000
const EDIT_TIME_PRECISION_MS = 60 * 1000
const REQUEST_SPACING_MS = 400
const MAX_INDEXED_CHARS = 100_000
const ERROR_MAX_LENGTH = 500
const UNREAD_PAGES_LIMIT = 20
const MAX_CHECKED_BLOCKS = 10
const NOT_FOUND_STATUS = 404
const UNREADABLE_DATABASE_STATUSES = new Set([403, 404])
const INDEX_VERSION = 3

let intervalHandle = null
let isSyncing = false

function isIndexable(page) {
  return Boolean(page.url && page.lastEditedTime)
}

function isBeforeCutoff(page, cutoff) {
  return Date.parse(page.lastEditedTime) < cutoff
}

async function findUnreadableBlocks(blockIds) {
  const unreadable = []

  for (const id of blockIds.slice(0, MAX_CHECKED_BLOCKS)) {
    if (!(await isBlockReadable(id))) unreadable.push(id)
    await sleep(REQUEST_SPACING_MS)
  }

  return [...unreadable, ...blockIds.slice(MAX_CHECKED_BLOCKS)]
}

function describeUnreadBlocks(page, markdown, blockIds) {
  return blockIds.map(id => {
    return { id, url: `${page.url}#${id.replaceAll('-', '')}`, section: findBlockSection(markdown, id) }
  })
}

async function readDatabaseTitle(dataSourceId) {
  try {
    return await getDataSourceTitle(dataSourceId)
  } catch (err) {
    if (!UNREADABLE_DATABASE_STATUSES.has(err.status)) throw err

    return ''
  }
}

async function findDatabaseTitle(dataSourceId, databaseTitles) {
  if (!dataSourceId) return null

  if (!databaseTitles.has(dataSourceId)) databaseTitles.set(dataSourceId, await readDatabaseTitle(dataSourceId))

  return databaseTitles.get(dataSourceId)
}

async function indexPage(page, { seenAt, databaseTitles }) {
  const { markdown, unknownBlockIds } = await getPageMarkdown(page.id)
  const unreadable = await findUnreadableBlocks(unknownBlockIds)
  const databaseTitle = await findDatabaseTitle(page.dataSourceId, databaseTitles)
  const content = [page.propertiesText, markdown].filter(Boolean).join('\n\n').slice(0, MAX_INDEXED_CHARS)

  await upsertNotionPage({
    id: page.id,
    title: page.title,
    url: page.url,
    content,
    lastEditedAt: new Date(page.lastEditedTime),
    unreadBlocks: unreadable.length,
    unreadBlockList: describeUnreadBlocks(page, markdown, unreadable),
    seenAt,
    dataSourceId: page.dataSourceId,
    databaseTitle,
    searchTitle: foldIndexText(page.title),
    searchContent: foldIndexText(content),
    searchDatabase: foldIndexText(databaseTitle ?? ''),
  })
  await sleep(REQUEST_SPACING_MS)
}

async function indexReadablePage(page, options) {
  try {
    await indexPage(page, options)
  } catch (err) {
    if (err.status !== NOT_FOUND_STATUS) throw err

    console.error(`[notion-index] Skipped page ${page.id}:`, err.message)
  }
}

function hasCurrentDatabaseTitle(page, entry, databaseTitles) {
  return !page.dataSourceId || entry.databaseTitle === databaseTitles.get(page.dataSourceId)
}

function isIndexedUpToDate(page, { indexed, rereadFrom, databaseTitles }) {
  const editedAt = Date.parse(page.lastEditedTime)
  const entry = indexed.get(page.id)
  const isUnchanged = entry?.editedAt === editedAt && entry.unreadBlocks === 0 && editedAt < rereadFrom

  return isUnchanged && hasCurrentDatabaseTitle(page, entry, databaseTitles)
}

async function loadDatabaseTitles(pages, databaseTitles) {
  for (const page of pages) await findDatabaseTitle(page.dataSourceId, databaseTitles)
}

async function indexBatch(pages, { seenAt, rereadFrom, databaseTitles }) {
  const indexable = pages.filter(isIndexable)
  const indexed = await getIndexedPages(indexable.map(page => page.id))

  await loadDatabaseTitles(indexable, databaseTitles)

  const isUpToDate = page => isIndexedUpToDate(page, { indexed, rereadFrom, databaseTitles })
  const stale = indexable.filter(page => !isUpToDate(page))
  const upToDateIds = indexable.filter(isUpToDate).map(page => page.id)

  for (const page of stale) await indexReadablePage(page, { seenAt, databaseTitles })

  await markNotionPagesSeen(upToDateIds, seenAt)
}

async function walkPages({ cutoff, ...options }) {
  let cursor = null

  do {
    const { pages, nextCursor } = await listPagesByLastEdit(cursor)
    const recent = pages.filter(page => !isBeforeCutoff(page, cutoff))

    await indexBatch(recent, options)
    await sleep(REQUEST_SPACING_MS)
    cursor = recent.length === pages.length ? nextCursor : null
  } while (cursor)
}

async function loadState() {
  return (await getConfigValue(STATE_KEY)) ?? {}
}

function rereadWindowStart(state) {
  if (!state.lastSyncAt) return Infinity

  return Date.parse(state.lastSyncAt) - EDIT_TIME_PRECISION_MS
}

async function sweepUnseenPages(startedAt) {
  const deleted = await deleteNotionPagesNotSeenSince(startedAt)

  if (deleted > 0) console.log(`[notion-index] Sweep removed ${deleted} page(s)`)
}

function isFullSyncDue(state, now) {
  return state.indexVersion !== INDEX_VERSION || now - Date.parse(state.lastFullSyncAt) >= FULL_SYNC_INTERVAL_MS
}

async function runSync() {
  const state = await loadState()
  const startedAt = new Date()
  const isFull = isFullSyncDue(state, startedAt.getTime())
  const cutoff = isFull ? 0 : Date.parse(state.lastSyncAt) - WATERMARK_OVERLAP_MS

  await walkPages({ cutoff, seenAt: startedAt, rereadFrom: rereadWindowStart(state), databaseTitles: new Map() })
  if (isFull) await sweepUnseenPages(startedAt)

  await setConfigValue(STATE_KEY, {
    lastSyncAt: startedAt.toISOString(),
    lastFullSyncAt: isFull ? startedAt.toISOString() : state.lastFullSyncAt,
    indexVersion: INDEX_VERSION,
    lastError: null,
  })
}

function describeError(err) {
  return err.cause?.message ?? err.message
}

async function recordError(reason) {
  const state = await loadState()

  await setConfigValue(STATE_KEY, { ...state, lastError: reason.slice(0, ERROR_MAX_LENGTH) })
}

export async function syncNotionIndex() {
  if (isSyncing) return

  isSyncing = true
  try {
    if (await isNotionConfigured()) await runSync()
  } catch (err) {
    const reason = describeError(err)

    console.error('[notion-index] Sync failed:', reason)
    await recordError(reason).catch(stateErr => {
      console.error('[notion-index] Failed to store the error:', stateErr.message)
    })
  } finally {
    isSyncing = false
  }
}

export async function getNotionIndexStatus() {
  const [state, counts, unread] = await Promise.all([
    loadState(),
    countNotionPages(),
    listNotionPagesWithUnreadBlocks(UNREAD_PAGES_LIMIT),
  ])

  return {
    ...counts,
    syncing: isSyncing,
    lastSyncAt: state.lastSyncAt ?? null,
    lastError: state.lastError ?? null,
    unread,
  }
}

export async function resetNotionIndex({ purge }) {
  if (purge) await deleteAllNotionPages()

  await setConfigValue(STATE_KEY, {})
}

export function startNotionIndexSync() {
  if (intervalHandle) return intervalHandle

  intervalHandle = setInterval(syncNotionIndex, SYNC_INTERVAL_MS)
  intervalHandle.unref?.()
  syncNotionIndex()

  return intervalHandle
}

export function stopNotionIndexSync() {
  if (!intervalHandle) return

  clearInterval(intervalHandle)
  intervalHandle = null
}

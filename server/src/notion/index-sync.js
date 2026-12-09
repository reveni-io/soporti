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
import { getPageMarkdown, isBlockReadable, listPagesByLastEdit } from './client.js'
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
const ROW_PARENT_TYPES = new Set(['database_id', 'data_source_id'])
const NOT_FOUND_STATUS = 404

let intervalHandle = null
let isSyncing = false

function isIndexable(page) {
  return Boolean(page.url && page.lastEditedTime) && !ROW_PARENT_TYPES.has(page.parentType)
}

function isBeforeCutoff(page, cutoff) {
  return Date.parse(page.lastEditedTime) < cutoff
}

export async function findUnreadableBlocks(blockIds, { pauseMs = 0 } = {}) {
  const unreadable = []

  for (const id of blockIds.slice(0, MAX_CHECKED_BLOCKS)) {
    if (!(await isBlockReadable(id))) unreadable.push(id)
    await sleep(pauseMs)
  }

  return [...unreadable, ...blockIds.slice(MAX_CHECKED_BLOCKS)]
}

async function indexPage(page, seenAt) {
  const { markdown, unknownBlockIds } = await getPageMarkdown(page.id)
  const unreadable = await findUnreadableBlocks(unknownBlockIds, { pauseMs: REQUEST_SPACING_MS })
  const content = markdown.slice(0, MAX_INDEXED_CHARS)

  await upsertNotionPage({
    id: page.id,
    title: page.title,
    url: page.url,
    content,
    lastEditedAt: new Date(page.lastEditedTime),
    unreadBlocks: unreadable.length,
    seenAt,
    searchTitle: foldIndexText(page.title),
    searchContent: foldIndexText(content),
  })
  await sleep(REQUEST_SPACING_MS)
}

async function indexReadablePage(page, seenAt) {
  try {
    await indexPage(page, seenAt)
  } catch (err) {
    if (err.status !== NOT_FOUND_STATUS) throw err

    console.error(`[notion-index] Skipped page ${page.id}:`, err.message)
  }
}

function isIndexedUpToDate(page, { indexed, rereadFrom }) {
  const editedAt = Date.parse(page.lastEditedTime)
  const entry = indexed.get(page.id)

  return entry?.editedAt === editedAt && entry.unreadBlocks === 0 && editedAt < rereadFrom
}

async function indexBatch(pages, { seenAt, rereadFrom }) {
  const indexable = pages.filter(isIndexable)
  const indexed = await getIndexedPages(indexable.map(page => page.id))
  const isUpToDate = page => isIndexedUpToDate(page, { indexed, rereadFrom })
  const stale = indexable.filter(page => !isUpToDate(page))
  const upToDateIds = indexable.filter(isUpToDate).map(page => page.id)

  for (const page of stale) await indexReadablePage(page, seenAt)

  await markNotionPagesSeen(upToDateIds, seenAt)
}

async function walkPages({ cutoff, seenAt, rereadFrom }) {
  let cursor = null

  do {
    const { pages, nextCursor } = await listPagesByLastEdit(cursor)
    const recent = pages.filter(page => !isBeforeCutoff(page, cutoff))

    await indexBatch(recent, { seenAt, rereadFrom })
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
  return !state.lastFullSyncAt || now - Date.parse(state.lastFullSyncAt) >= FULL_SYNC_INTERVAL_MS
}

async function runSync() {
  const state = await loadState()
  const startedAt = new Date()
  const isFull = isFullSyncDue(state, startedAt.getTime())
  const cutoff = isFull ? 0 : Date.parse(state.lastSyncAt) - WATERMARK_OVERLAP_MS

  await walkPages({ cutoff, seenAt: startedAt, rereadFrom: rereadWindowStart(state) })
  if (isFull) await sweepUnseenPages(startedAt)

  await setConfigValue(STATE_KEY, {
    lastSyncAt: startedAt.toISOString(),
    lastFullSyncAt: isFull ? startedAt.toISOString() : state.lastFullSyncAt,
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
  const [state, pages, unread] = await Promise.all([
    loadState(),
    countNotionPages(),
    listNotionPagesWithUnreadBlocks(UNREAD_PAGES_LIMIT),
  ])

  return { pages, syncing: isSyncing, lastSyncAt: state.lastSyncAt ?? null, lastError: state.lastError ?? null, unread }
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

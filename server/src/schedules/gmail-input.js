import { SCHEDULE_INPUT_GMAIL } from '../constants.js'
import { MAX_LIST_RESULTS, getThread, listMessageRefs, threadLink } from '../gmail/client.js'
import { buildItemKey, messageIdOf } from './input-keys.js'

const MAX_LIST_PAGES = 10
const MS_PER_SECOND = 1000
const TRUNCATION_NOTICE = `More than ${(MAX_LIST_PAGES * MAX_LIST_RESULTS).toLocaleString('en-US')} emails match the search since the last run: only the newest ones were checked.`

function windowQuery(query, since) {
  return `(${query}) after:${Math.floor(since.getTime() / MS_PER_SECOND)} -from:me`
}

function toCandidate(threadId, messageId) {
  return { key: buildItemKey(SCHEDULE_INPUT_GMAIL, threadId, messageId), ref: threadId }
}

async function newestMessagePerThread(userId, query) {
  const newest = new Map()
  let cursor = null

  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const data = await listMessageRefs(userId, { query, cursor, isBulk: true })
    for (const ref of data.refs) {
      if (!newest.has(ref.threadId)) newest.set(ref.threadId, ref.id)
    }

    cursor = data.nextCursor
    if (!cursor) return { newest, truncated: false }
  }

  return { newest, truncated: true }
}

export async function findCandidates(userId, settings, { since }) {
  const { newest, truncated } = await newestMessagePerThread(userId, windowQuery(settings.query, since))
  const candidates = [...newest].map(([threadId, messageId]) => toCandidate(threadId, messageId))

  return { candidates, notices: truncated ? [TRUNCATION_NOTICE] : [], isTruncated: truncated, uncheckedSince: null }
}

export function recheckCandidate(_userId, row) {
  return { key: row.itemKey, ref: row.ref }
}

export async function readItem(userId, candidate, { timezone }) {
  const thread = await getThread(userId, candidate.ref, { timeZone: timezone, isBulk: true })
  const message = thread.messages.findLast(threadMessage => !threadMessage.draft)
  if (message?.id !== messageIdOf(candidate.key)) return null

  return {
    ...candidate,
    label: `${thread.subject || 'No subject'} · ${message.from ?? 'unknown sender'}`,
    url: thread.url,
    data: thread,
  }
}

export function linkRef(userId, ref) {
  return threadLink(userId, ref)
}

export function describeItem(item) {
  const { messages, ...thread } = item.data

  return JSON.stringify({ ...thread, messagesNewestFirst: [...messages].reverse() })
}

import { GMAIL_NOT_FROM_ME, SCHEDULE_INPUT_GMAIL } from '../constants.js'
import { MAX_LIST_RESULTS, getThread, listMessageRefs, threadLink } from '../gmail/client.js'
import { buildItemKey, messageIdOf } from './input-keys.js'

const MAX_LIST_PAGES = 10
const MS_PER_SECOND = 1000
const TRUNCATION_NOTICE = `More than ${(MAX_LIST_PAGES * MAX_LIST_RESULTS).toLocaleString('en-US')} emails match the search since the last run: only the newest ones were checked.`

function windowQuery(query, since) {
  return `(${query}) after:${Math.floor(since.getTime() / MS_PER_SECOND)} ${GMAIL_NOT_FROM_ME}`
}

function toCandidate(threadId, messageId) {
  return { key: buildItemKey(SCHEDULE_INPUT_GMAIL, threadId, messageId), ref: threadId }
}

async function listNewestMessages(userId, query, { isEveryMessage }) {
  const newest = new Map()
  let cursor = null

  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const data = await listMessageRefs(userId, { query, cursor, isBulk: true })
    for (const ref of data.refs) {
      const slot = isEveryMessage ? ref.id : ref.threadId

      if (!newest.has(slot)) newest.set(slot, ref)
    }

    cursor = data.nextCursor
    if (!cursor) return { newest, truncated: false }
  }

  return { newest, truncated: true }
}

export async function findCandidates(userId, settings, { since, isEveryMessage = false }) {
  const { newest, truncated } = await listNewestMessages(userId, windowQuery(settings.query, since), { isEveryMessage })
  const candidates = [...newest.values()].map(ref => toCandidate(ref.threadId, ref.id))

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

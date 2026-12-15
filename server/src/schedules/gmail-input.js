import { SCHEDULE_INPUT_GMAIL, SCHEDULE_INPUT_MAX_ITEMS } from '../constants.js'
import { MAX_SEARCH_RESULTS, getThread, searchMessages } from '../gmail/client.js'
import { mapWithConcurrency } from '../review/concurrency.js'
import { buildItemKey, messageIdOf } from './input-keys.js'

const MAX_SEARCH_PAGES = 12
const READ_CONCURRENCY = 3
const MS_PER_SECOND = 1000

function windowQuery(query, since) {
  return `(${query}) after:${Math.floor(since.getTime() / MS_PER_SECOND)} -from:me`
}

function toItem(thread, messageId) {
  const message = thread.messages.at(-1)

  return {
    key: buildItemKey(SCHEDULE_INPUT_GMAIL, thread.threadId, messageId),
    ref: thread.threadId,
    label: `${thread.subject || 'No subject'} · ${message.from ?? 'unknown sender'}`,
    url: thread.url,
    data: thread,
  }
}

async function newestMessagePerThread(userId, { query, timezone }) {
  const newest = new Map()
  let cursor = null

  for (let page = 0; page < MAX_SEARCH_PAGES; page++) {
    const data = await searchMessages(userId, { query, maxResults: MAX_SEARCH_RESULTS, cursor, timeZone: timezone })
    for (const message of data.messages) {
      if (!newest.has(message.threadId)) newest.set(message.threadId, message.id)
    }

    cursor = data.nextCursor
    if (!cursor || newest.size >= SCHEDULE_INPUT_MAX_ITEMS) break
  }

  return newest
}

async function readUnansweredThread(userId, { threadId, messageId, timezone }) {
  const thread = await getThread(userId, threadId, { timeZone: timezone })
  if (thread.messages.at(-1)?.id !== messageId) return null

  return toItem(thread, messageId)
}

async function readOrSkip(userId, request) {
  try {
    return await readUnansweredThread(userId, request)
  } catch (err) {
    console.error(`[schedules] Failed to read Gmail thread ${request.threadId} for an input:`, err.message)
    return null
  }
}

export async function findItems(userId, settings, { since, timezone }) {
  const newest = await newestMessagePerThread(userId, { query: windowQuery(settings.query, since), timezone })
  const items = await mapWithConcurrency([...newest], READ_CONCURRENCY, ([threadId, messageId]) => {
    return readOrSkip(userId, { threadId, messageId, timezone })
  })

  return { items: items.filter(Boolean), notices: [] }
}

export async function recheckItem(userId, row, { timezone }) {
  return readUnansweredThread(userId, { threadId: row.ref, messageId: messageIdOf(row.itemKey), timezone })
}

export function describeItem(item) {
  const { messages, ...thread } = item.data

  return JSON.stringify({ ...thread, messagesNewestFirst: [...messages].reverse() })
}

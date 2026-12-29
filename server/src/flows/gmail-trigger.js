import { getThread, searchMessages } from '../gmail/client.js'
import { findCandidates } from '../schedules/gmail-input.js'

const EACH_MESSAGE_MODE = 'message'
const LOOK_BACK_MS = 6 * 60 * 60_000

export class NoEmailMatchError extends Error {}

export async function readEmailTrigger(userId, threadId) {
  const thread = await getThread(userId, threadId)
  const newest = thread.messages.at(-1)

  return {
    id: thread.threadId,
    url: thread.url,
    subject: thread.subject ?? '',
    from: newest?.from ?? '',
    body: newest?.body ?? '',
  }
}

export async function readNewestEmail(userId, start) {
  const { messages } = await searchMessages(userId, { query: start.values.query, maxResults: 1 })

  if (messages.length === 0) throw new NoEmailMatchError(`No email matches "${start.values.query}".`)

  return readEmailTrigger(userId, messages[0].threadId)
}

function toItem(candidate, mode) {
  const key = mode === EACH_MESSAGE_MODE ? candidate.key : `thread:${candidate.ref}`

  return { key, ref: candidate.ref }
}

function windowStart(since, watchedSince) {
  const lookedBack = Math.max(since.getTime() - LOOK_BACK_MS, watchedSince.getTime())

  return new Date(Math.min(since.getTime(), lookedBack))
}

export async function findEmailItems(userId, start, since, { watchedSince = since } = {}) {
  const window = { since: windowStart(since, watchedSince) }
  const { candidates, notices } = await findCandidates(userId, { query: start.values.query }, window)

  for (const notice of notices) console.error(`[flows] Gmail search of user ${userId}:`, notice)

  return { items: candidates.map(candidate => toItem(candidate, start.values.mode)), checkedUntil: null }
}

import { getThread, searchMessages } from '../gmail/client.js'
import { findCandidates } from '../schedules/gmail-input.js'

const EACH_MESSAGE_MODE = 'message'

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

  if (messages.length === 0) throw new Error(`No email matches "${start.values.query}".`)

  return readEmailTrigger(userId, messages[0].threadId)
}

function toItem(candidate, mode) {
  const key = mode === EACH_MESSAGE_MODE ? candidate.key : `thread:${candidate.ref}`

  return { key, ref: candidate.ref }
}

export async function findEmailItems(userId, start, since) {
  const { candidates } = await findCandidates(userId, { query: start.values.query }, { since })

  return { items: candidates.map(candidate => toItem(candidate, start.values.mode)), checkedUntil: null }
}

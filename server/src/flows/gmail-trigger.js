import { FLOW_EACH_MESSAGE_MODE } from '../constants.js'
import { getThread, searchMessages } from '../gmail/client.js'
import { findCandidates } from '../schedules/gmail-input.js'
import { messageIdOf } from '../schedules/input-keys.js'

const SEARCH_TOO_BIG =
  'Its Gmail search finds more emails than a flow can read at once, so it could miss new ones. Narrow the search and turn the flow on again.'

const LOOK_BACK_MS = 6 * 60 * 60_000
const NOT_FROM_ME = '-from:me'
const THREAD_KEY_PREFIX = 'thread:'
const EMAIL_GONE = 'The email that matched is no longer in its conversation: it was deleted or moved.'

export class NoEmailMatchError extends Error {}

export async function readEmailTrigger(userId, { threadId, messageId }) {
  const thread = await getThread(userId, threadId)
  const email = thread.messages.find(message => message.id === messageId)

  if (!email) throw new NoEmailMatchError(EMAIL_GONE)

  return {
    id: thread.threadId,
    url: thread.url,
    subject: thread.subject ?? '',
    from: email.from ?? '',
    body: email.body,
  }
}

export async function readNewestEmail(userId, start) {
  const query = `(${start.values.query}) ${NOT_FROM_ME}`
  const { messages } = await searchMessages(userId, { query, maxResults: 1 })

  if (messages.length === 0) throw new NoEmailMatchError(`No email from someone else matches "${start.values.query}".`)

  return readEmailTrigger(userId, { threadId: messages[0].threadId, messageId: messages[0].id })
}

function toItem(candidate, mode) {
  const key = mode === FLOW_EACH_MESSAGE_MODE ? candidate.key : `${THREAD_KEY_PREFIX}${candidate.ref}`

  return { key, ref: candidate.ref, messageId: messageIdOf(candidate.key) }
}

function windowStart(since, watchedSince) {
  const lookedBack = Math.max(since.getTime() - LOOK_BACK_MS, watchedSince.getTime())

  return new Date(Math.min(since.getTime(), lookedBack))
}

export async function findEmailItems(userId, start, since, { watchedSince = since } = {}) {
  const everyMessage = start.values.mode === FLOW_EACH_MESSAGE_MODE
  const window = { since: windowStart(since, watchedSince), everyMessage }
  const { candidates, isTruncated } = await findCandidates(userId, { query: start.values.query }, window)
  const items = candidates.map(candidate => toItem(candidate, start.values.mode))

  return { items, checkedUntil: null, tooBig: isTruncated ? SEARCH_TOO_BIG : null }
}

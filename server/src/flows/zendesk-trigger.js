import { FLOW_EACH_MESSAGE_MODE, ZENDESK_LOOK_BACK_MS } from '../constants.js'
import { findCustomerMessages, isCustomerComment } from '../schedules/zendesk-input.js'
import { messageIdOf } from '../schedules/input-keys.js'
import { findComment, getNewestComments, getTicket } from '../zendesk/client.js'
import { windowStart } from './trigger-window.js'

const OPEN_STATUSES = ['new', 'open', 'pending', 'hold']

const TICKET_KEY_PREFIX = 'ticket:'
const SECOND_MS = 1000
const VIEW_TOO_BIG =
  'Its Zendesk view holds more tickets than a flow can read at once, so it could miss new messages. Narrow the view and turn the flow on again.'

function findCustomerMessage(comments) {
  const [description] = comments

  return comments.findLast(isCustomerComment) ?? (description?.public ? description : null)
}

async function listComments(userId, ticket) {
  if (!ticket.notice) return ticket.comments

  const newest = await getNewestComments(userId, ticket.id)

  return [...ticket.comments, ...[...newest].reverse()]
}

async function findNamedMessage(userId, comments, { ticket, messageId }) {
  const listed = comments.find(comment => String(comment.id) === messageId)
  const message = listed ?? (ticket.notice ? await findComment(userId, ticket.id, messageId) : null)

  if (!message) throw new Error(`Message ${messageId} is no longer among the comments of ticket ${ticket.id}.`)

  return message
}

async function readCustomerMessage(userId, ticket, messageId) {
  const comments = await listComments(userId, ticket)

  if (!messageId) return findCustomerMessage(comments)

  return findNamedMessage(userId, comments, { ticket, messageId })
}

export async function readTicketTrigger(userId, reference, messageId = null) {
  const ticket = await getTicket(userId, reference)
  const message = await readCustomerMessage(userId, ticket, messageId)

  return {
    id: String(ticket.id),
    url: ticket.url,
    subject: ticket.subject,
    customer: ticket.requester?.name ?? '',
    body: message?.body ?? '',
  }
}

function toItem(candidate, mode) {
  const key = mode === FLOW_EACH_MESSAGE_MODE ? candidate.key : `${TICKET_KEY_PREFIX}${candidate.ref}`

  return { key, ref: candidate.ref, messageId: messageIdOf(candidate.key) }
}

function uniqueItems(items) {
  return [...new Map(items.map(item => [item.key, item])).values()]
}

function wholeSecondOf(date) {
  return new Date(Math.floor(date.getTime() / SECOND_MS) * SECOND_MS)
}

export async function findTicketItems(userId, start, since, { watchedSince = since } = {}) {
  const settings = { views: [start.values.view], statuses: OPEN_STATUSES }
  const window = { since: wholeSecondOf(windowStart(since, { watchedSince, lookBackMs: ZENDESK_LOOK_BACK_MS })) }
  const { candidates, isTruncated, uncheckedSince } = await findCustomerMessages(userId, settings, window)
  const items = candidates.map(candidate => toItem(candidate, start.values.mode))

  return {
    items: uniqueItems(items),
    retryFrom: uncheckedSince ? since : null,
    tooBig: isTruncated ? VIEW_TOO_BIG : null,
  }
}

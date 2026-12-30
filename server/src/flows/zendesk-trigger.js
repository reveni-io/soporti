import { FLOW_EACH_MESSAGE_MODE } from '../constants.js'
import { findCustomerMessages, isCustomerComment } from '../schedules/zendesk-input.js'
import { getNewestComments, getTicket } from '../zendesk/client.js'

const OPEN_STATUSES = ['new', 'open', 'pending', 'hold']

function findCustomerMessage(comments) {
  return comments.findLast(isCustomerComment) ?? comments.find(comment => comment.public) ?? null
}

async function readCustomerMessage(userId, ticket) {
  if (!ticket.notice) return findCustomerMessage(ticket.comments)

  const newest = await getNewestComments(userId, ticket.id)

  return newest.find(isCustomerComment) ?? findCustomerMessage(ticket.comments)
}

export async function readTicketTrigger(userId, reference) {
  const ticket = await getTicket(userId, reference)
  const message = await readCustomerMessage(userId, ticket)

  return {
    id: String(ticket.id),
    url: ticket.url,
    subject: ticket.subject,
    customer: ticket.requester?.name ?? '',
    body: message?.body ?? '',
  }
}

function toItem(candidate, mode) {
  const key = mode === FLOW_EACH_MESSAGE_MODE ? candidate.key : `ticket:${candidate.ref}`

  return { key, ref: candidate.ref }
}

export async function findTicketItems(userId, start, since) {
  const settings = { views: [start.values.view], statuses: OPEN_STATUSES }
  const { candidates, notices, uncheckedSince } = await findCustomerMessages(userId, settings, { since })

  for (const notice of notices) console.error(`[flows] Zendesk view of user ${userId}:`, notice)

  return { items: candidates.map(candidate => toItem(candidate, start.values.mode)), checkedUntil: uncheckedSince }
}

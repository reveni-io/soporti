import { findCandidates } from '../schedules/zendesk-input.js'
import { getNewestComments, getTicket } from '../zendesk/client.js'

const CUSTOMER_ROLE = 'end-user'
const OPEN_STATUSES = ['new', 'open', 'pending', 'hold']
const EACH_MESSAGE_MODE = 'message'

function isFromCustomer(comment) {
  return comment.public && comment.authorRole === CUSTOMER_ROLE
}

function findCustomerMessage(comments) {
  return comments.findLast(isFromCustomer) ?? comments.find(comment => comment.public) ?? null
}

async function readCustomerMessage(userId, ticket) {
  if (!ticket.notice) return findCustomerMessage(ticket.comments)

  const newest = await getNewestComments(userId, ticket.id)

  return newest.find(isFromCustomer) ?? findCustomerMessage(ticket.comments)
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
  const key = mode === EACH_MESSAGE_MODE ? candidate.key : `ticket:${candidate.ref}`

  return { key, ref: candidate.ref }
}

export async function findTicketItems(userId, start, since) {
  const settings = { views: [start.values.view], statuses: OPEN_STATUSES }
  const { candidates, uncheckedSince } = await findCandidates(userId, settings, { since })

  return { items: candidates.map(candidate => toItem(candidate, start.values.mode)), checkedUntil: uncheckedSince }
}

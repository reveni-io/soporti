import { findCandidates } from '../schedules/zendesk-input.js'
import { getTicket } from '../zendesk/client.js'

const CUSTOMER_ROLE = 'end-user'
const OPEN_STATUSES = ['new', 'open', 'pending', 'hold']
const EACH_MESSAGE_MODE = 'message'

function findCustomerMessage(comments) {
  const fromCustomer = comments.filter(comment => comment.public && comment.authorRole === CUSTOMER_ROLE)

  return fromCustomer.at(-1) ?? comments[0] ?? null
}

export async function readTicketTrigger(userId, reference) {
  const ticket = await getTicket(userId, reference)

  return {
    id: String(ticket.id),
    url: ticket.url,
    subject: ticket.subject,
    customer: ticket.requester?.name ?? '',
    body: findCustomerMessage(ticket.comments)?.body ?? '',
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

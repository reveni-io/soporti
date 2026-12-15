import { SCHEDULE_INPUT_ZENDESK } from '../constants.js'
import { mapWithConcurrency } from '../review/concurrency.js'
import { getTicket, listViewTickets, searchTickets } from '../zendesk/client.js'
import { buildItemKey, messageIdOf } from './input-keys.js'

const MAX_VIEW_PAGES = 10
const VIEW_PAGE_SIZE = 100
const READ_CONCURRENCY = 5
const CUSTOMER_ROLE = 'end-user'
const OTHER_TICKETS_COUNT = 5
const OTHER_TICKET_MAX_CHARS = 3_000
const OTHER_TICKETS_UNAVAILABLE = 'The other tickets of this customer could not be loaded.'

function toItem(ticket, comment) {
  return {
    key: buildItemKey(SCHEDULE_INPUT_ZENDESK, ticket.id, comment.id),
    ref: String(ticket.id),
    label: `#${ticket.id} · ${ticket.subject || 'No subject'}`,
    url: ticket.url,
    data: ticket,
  }
}

function lastCustomerComment(ticket) {
  const last = ticket.comments.at(-1)
  if (!last?.public || last.authorRole !== CUSTOMER_ROLE) return null

  return last
}

async function listViewCandidates(userId, view, { statuses, since }) {
  const tickets = []
  let cursor = null

  for (let page = 0; page < MAX_VIEW_PAGES; page++) {
    const data = await listViewTickets(userId, view.id, cursor)
    tickets.push(
      ...data.tickets.filter(ticket => statuses.includes(ticket.status) && new Date(ticket.updatedAt) >= since)
    )
    cursor = data.nextCursor
    if (!cursor) return { tickets, truncated: false }
  }

  return { tickets, truncated: true }
}

async function readView(userId, view, filters) {
  try {
    return await listViewCandidates(userId, view, filters)
  } catch (err) {
    throw new Error(`Could not read the Zendesk view "${view.title || view.id}": ${err.message}`, { cause: err })
  }
}

async function readNewCustomerMessage(userId, ticketId, since) {
  try {
    const ticket = await getTicket(userId, String(ticketId))
    const comment = lastCustomerComment(ticket)
    if (!comment || new Date(comment.createdAt) < since) return null

    return toItem(ticket, comment)
  } catch (err) {
    console.error(`[schedules] Failed to read Zendesk ticket ${ticketId} for an input:`, err.message)
    return null
  }
}

function truncationNotice(view) {
  return `The view "${view.title || view.id}" holds more than ${MAX_VIEW_PAGES * VIEW_PAGE_SIZE} tickets: only the first ${MAX_VIEW_PAGES * VIEW_PAGE_SIZE} were checked.`
}

export async function findItems(userId, settings, { since }) {
  const filters = { statuses: settings.statuses, since }
  const views = []
  for (const view of settings.views) views.push(await readView(userId, view, filters))

  const ticketIds = [...new Set(views.flatMap(view => view.tickets.map(ticket => ticket.id)))]
  const items = await mapWithConcurrency(ticketIds, READ_CONCURRENCY, id => readNewCustomerMessage(userId, id, since))
  const notices = settings.views.filter((_, index) => views[index].truncated).map(truncationNotice)

  return { items: items.filter(Boolean), notices }
}

export async function recheckItem(userId, row) {
  const ticket = await getTicket(userId, row.ref)
  const comment = lastCustomerComment(ticket)
  if (!comment || String(comment.id) !== messageIdOf(row.itemKey)) return null

  return toItem(ticket, comment)
}

function fitPublicComments(comments) {
  const fitted = []
  let remaining = OTHER_TICKET_MAX_CHARS

  for (const comment of [...comments].reverse().filter(entry => entry.public)) {
    if (remaining <= 0) break

    const body = comment.body.slice(0, remaining)
    remaining -= body.length
    fitted.push({ author: comment.author, authorRole: comment.authorRole, createdAt: comment.createdAt, body })
  }

  return fitted
}

async function readOtherTicket(userId, id) {
  const ticket = await getTicket(userId, String(id))

  return {
    id: ticket.id,
    url: ticket.url,
    subject: ticket.subject,
    status: ticket.status,
    createdAt: ticket.createdAt,
    publicMessagesNewestFirst: fitPublicComments(ticket.comments),
  }
}

async function loadOtherTickets(userId, ticket) {
  const email = ticket.requester?.email
  if (!email) return []

  try {
    const { tickets } = await searchTickets(userId, `requester:${email} order_by:updated_at sort:desc`)
    const others = tickets.filter(other => other.id !== ticket.id).slice(0, OTHER_TICKETS_COUNT)

    return await mapWithConcurrency(others, READ_CONCURRENCY, other => readOtherTicket(userId, other.id))
  } catch (err) {
    console.error(`[schedules] Failed to load the other tickets of Zendesk ticket ${ticket.id}:`, err.message)
    return OTHER_TICKETS_UNAVAILABLE
  }
}

function newestFirst({ comments, ...ticket }) {
  return { ...ticket, commentsNewestFirst: [...comments].reverse() }
}

export async function describeItem(item, { userId, settings }) {
  const ticket = newestFirst(item.data)
  if (!settings.includeOtherTickets) return JSON.stringify({ ticket })

  return JSON.stringify({ ticket, otherTicketsOfThisCustomer: await loadOtherTickets(userId, item.data) })
}

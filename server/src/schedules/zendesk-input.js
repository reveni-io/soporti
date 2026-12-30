import { SCHEDULE_INPUT_ZENDESK } from '../constants.js'
import { mapWithConcurrency } from '../review/concurrency.js'
import {
  getLatestComment,
  getNewestComments,
  getTicket,
  listViewTickets,
  searchTickets,
  ticketLink,
} from '../zendesk/client.js'
import { buildItemKey, messageIdOf } from './input-keys.js'

const MAX_VIEW_PAGES = 10
const VIEW_PAGE_SIZE = 100
const CHECK_CONCURRENCY = 5
const NEWEST_COMMENTS_CHECKED = 20
const READ_CONCURRENCY = 3
const CUSTOMER_ROLE = 'end-user'
const OTHER_TICKETS_COUNT = 5
const OTHER_TICKET_MAX_CHARS = 3_000
const OTHER_TICKETS_MIN_BUDGET = 15_000
const OTHER_TICKETS_UNAVAILABLE = 'The other tickets of this customer could not be loaded.'
const OTHER_TICKETS_NO_ROOM =
  'Left out: this run handles many tickets at once, so there was no room for the other tickets of this customer.'

function toCandidate(ticketId, comment) {
  return { key: buildItemKey(SCHEDULE_INPUT_ZENDESK, ticketId, comment.id), ref: String(ticketId) }
}

export function isCustomerComment(comment) {
  return Boolean(comment?.public) && comment.authorRole === CUSTOMER_ROLE
}

async function listViewTicketsSince(userId, view, { statuses, since }) {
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
    return await listViewTicketsSince(userId, view, filters)
  } catch (err) {
    throw new Error(`Could not read the Zendesk view "${view.title || view.id}": ${err.message}`, { cause: err })
  }
}

async function findLatestIfCustomer(userId, ticketId) {
  const comment = await getLatestComment(userId, ticketId)

  return isCustomerComment(comment) ? [comment] : []
}

async function findCustomerComments(userId, ticketId) {
  const comments = await getNewestComments(userId, ticketId, NEWEST_COMMENTS_CHECKED)

  return comments.filter(isCustomerComment).reverse()
}

async function checkTicket(userId, ticket, { since, findComments }) {
  try {
    const comments = await findComments(userId, ticket.id)
    const fresh = comments.filter(comment => new Date(comment.createdAt) >= since)

    return { candidates: fresh.map(comment => toCandidate(ticket.id, comment)) }
  } catch (err) {
    console.error(`[schedules] Failed to check Zendesk ticket ${ticket.id} for an input:`, err.message)
    return { uncheckedSince: new Date(ticket.updatedAt) }
  }
}

function truncationNotice(view) {
  const limit = MAX_VIEW_PAGES * VIEW_PAGE_SIZE

  return `The view "${view.title || view.id}" holds more than ${limit} tickets: only the first ${limit} Zendesk lists were checked, and this input skips the rest. Narrow the view so it holds fewer tickets.`
}

function uncheckedNotice(count) {
  return `${count} ${count === 1 ? 'ticket' : 'tickets'} could not be checked: the next run checks them again.`
}

function uniqueTickets(views) {
  return [...new Map(views.flatMap(view => view.tickets.map(ticket => [ticket.id, ticket]))).values()]
}

function earliest(dates) {
  if (dates.length === 0) return null

  return new Date(Math.min(...dates.map(date => date.getTime())))
}

async function collectCandidates(userId, settings, { since, findComments }) {
  const filters = { statuses: settings.statuses, since }
  const views = []
  for (const view of settings.views) views.push(await readView(userId, view, filters))

  const checks = await mapWithConcurrency(uniqueTickets(views), CHECK_CONCURRENCY, ticket => {
    return checkTicket(userId, ticket, { since, findComments })
  })
  const unchecked = checks.filter(check => check.uncheckedSince).map(check => check.uncheckedSince)
  const notices = settings.views.filter((_, index) => views[index].truncated).map(truncationNotice)

  return {
    candidates: checks.flatMap(check => check.candidates ?? []),
    notices: unchecked.length > 0 ? [...notices, uncheckedNotice(unchecked.length)] : notices,
    uncheckedSince: earliest(unchecked),
  }
}

export function findCandidates(userId, settings, { since }) {
  return collectCandidates(userId, settings, { since, findComments: findLatestIfCustomer })
}

export function findCustomerMessages(userId, settings, { since }) {
  return collectCandidates(userId, settings, { since, findComments: findCustomerComments })
}

export async function recheckCandidate(userId, row) {
  const comment = await getLatestComment(userId, row.ref)
  if (!isCustomerComment(comment) || String(comment.id) !== messageIdOf(row.itemKey)) return null

  return toCandidate(row.ref, comment)
}

export async function readItem(userId, candidate) {
  const ticket = await getTicket(userId, candidate.ref)

  return {
    ...candidate,
    label: `#${ticket.id} · ${ticket.subject || 'No subject'}`,
    url: ticket.url,
    data: ticket,
  }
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

export function linkRef(userId, ref) {
  return ticketLink(userId, ref)
}

export async function describeItem(item, { userId, settings, budget }) {
  const ticket = newestFirst(item.data)
  if (!settings.includeOtherTickets) return JSON.stringify({ ticket })
  if (budget < OTHER_TICKETS_MIN_BUDGET)
    return JSON.stringify({ ticket, otherTicketsOfThisCustomer: OTHER_TICKETS_NO_ROOM })

  return JSON.stringify({ ticket, otherTicketsOfThisCustomer: await loadOtherTickets(userId, item.data) })
}

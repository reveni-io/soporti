import { capText, stripNullChars } from '../integrations/text.js'
import { redactSecrets } from '../review/output-guard.js'
import { renderNoteHtml } from './note-html.js'
import { getZendeskConnection, isZendeskConfigured } from './settings.js'

const REQUEST_TIMEOUT_MS = 15_000
const PAGE_SIZE = 100
const MAX_COMMENT_PAGES = 5
const TICKET_COMMENT_LIMIT = 5000
const MAX_VIEW_PAGES = 5
const MAX_SEARCH_PAGE = 10
const SEARCH_PAGE_LIMIT_ERROR =
  'Zendesk search only pages through the first 1,000 results: narrow the query (by date, status or tag) to reach the rest.'
const MAX_COMMENT_CHARS = 10_000
const MAX_ERROR_CHARS = 300
const TICKET_URL_RE = /^(?:https?:\/\/)?([a-z0-9-]+)\.zendesk\.com\/.*\/tickets\/(\d{1,20})(?:\D.*)?$/i
const TICKET_ID_RE = /^#?(\d{1,20})$/
const VIEW_ID_RE = /^\d{1,20}$/
const NOT_CONNECTED_MESSAGE =
  'Zendesk is not connected for this user. Connect a Zendesk account in Settings → Connections.'
const REJECTED_MESSAGE =
  'Zendesk rejected the credentials. The API token may have been revoked or the email may not match it — reconnect Zendesk in Settings → Connections.'
const FORBIDDEN_MESSAGE =
  'Zendesk refused the request: the agent behind this connection is not allowed to do that on this ticket.'
const COMMENTS_CAPPED_NOTICE = `Only the first ${PAGE_SIZE * MAX_COMMENT_PAGES} comments are included. The rest of the thread is missing — say so instead of treating this as the whole conversation.`

function authorization({ email, apiToken }) {
  return `Basic ${Buffer.from(`${email}/token:${apiToken}`).toString('base64')}`
}

function ticketUrl(subdomain, ticketId) {
  return `https://${subdomain}.zendesk.com/agent/tickets/${ticketId}`
}

async function describeFailure(res, path) {
  if (res.status === 401) return REJECTED_MESSAGE
  if (res.status === 403) return FORBIDDEN_MESSAGE

  const text = (await res.text()).slice(0, MAX_ERROR_CHARS)
  return `Zendesk API ${path} failed (${res.status}): ${text}`
}

async function requestFailure(res, path) {
  const message = await describeFailure(res, path)

  return Object.assign(new Error(message), { status: res.status, needsReconnect: res.status === 401 })
}

async function request(connection, path, { method = 'GET', body } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const res = await fetch(`https://${connection.subdomain}.zendesk.com/api/v2${path}`, {
      method,
      signal: controller.signal,
      headers: {
        Authorization: authorization(connection),
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

    if (!res.ok) throw await requestFailure(res, path)

    return res.json()
  } finally {
    clearTimeout(timer)
  }
}

export async function ticketLink(userId, ticketId) {
  const connection = await getZendeskConnection(userId)

  return connection ? ticketUrl(connection.subdomain, ticketId) : null
}

async function requireConnection(userId) {
  const connection = await getZendeskConnection(userId)
  if (!connection) throw Object.assign(new Error(NOT_CONNECTED_MESSAGE), { needsReconnect: true })

  return connection
}

export class TicketReferenceError extends Error {}

function parseTicketId(reference, subdomain) {
  const raw = String(reference ?? '').trim()

  const urlMatch = raw.match(TICKET_URL_RE)
  if (urlMatch) {
    if (urlMatch[1].toLowerCase() !== subdomain) {
      throw new TicketReferenceError(
        `That ticket belongs to ${urlMatch[1]}.zendesk.com, but this connection is ${subdomain}.zendesk.com.`
      )
    }
    return urlMatch[2]
  }

  const idMatch = raw.match(TICKET_ID_RE)
  if (idMatch) return idMatch[1]

  throw new TicketReferenceError(`"${raw}" is neither a Zendesk ticket id nor a ticket url.`)
}

function pagePath(path, cursor) {
  const separator = path.includes('?') ? '&' : '?'
  const cursorParam = cursor ? `&page[after]=${encodeURIComponent(cursor)}` : ''

  return `${path}${separator}page[size]=${PAGE_SIZE}${cursorParam}`
}

function nextCursor(data) {
  return data.meta?.has_more ? (data.meta.after_cursor ?? null) : null
}

async function* paginate(connection, path, maxPages) {
  let cursor = null

  for (let page = 0; page < maxPages; page++) {
    const data = await request(connection, pagePath(path, cursor))
    cursor = nextCursor(data)

    yield { data, hasMore: Boolean(cursor) }
    if (!cursor) return
  }
}

function indexUsers(users) {
  return new Map((users || []).map(user => [user.id, user]))
}

function toPerson(user) {
  if (!user) return null

  return { name: user.name ?? null, email: user.email ?? null }
}

function toCommentBody(comment) {
  const body = stripNullChars(comment.plain_body ?? comment.body ?? '')
  if (body.length <= MAX_COMMENT_CHARS) return { body }

  return { body: capText(body, MAX_COMMENT_CHARS), truncated: true }
}

function toComment(comment, users) {
  const author = users.get(comment.author_id)

  return {
    id: comment.id,
    author: author?.name ?? null,
    authorRole: author?.role ?? null,
    public: Boolean(comment.public),
    createdAt: comment.created_at,
    ...toCommentBody(comment),
  }
}

async function fetchComments(connection, ticketId) {
  const comments = []
  const users = new Map()
  let capped = false

  for await (const page of paginate(
    connection,
    `/tickets/${ticketId}/comments.json?include=users`,
    MAX_COMMENT_PAGES
  )) {
    for (const user of page.data.users || []) users.set(user.id, user)
    comments.push(...(page.data.comments || []))
    capped = page.hasMore
  }

  return { comments, users, capped }
}

async function fetchNewestComments(userId, ticketId, count) {
  const connection = await requireConnection(userId)
  const data = await request(
    connection,
    `/tickets/${ticketId}/comments.json?include=users&sort=-created_at&page[size]=${count}`
  )
  const users = indexUsers(data.users)

  return (data.comments || []).map(comment => toComment(comment, users))
}

export async function getLatestComment(userId, ticketId) {
  const [comment] = await fetchNewestComments(userId, ticketId, 1)

  return comment ?? null
}

export function getNewestComments(userId, ticketId) {
  return fetchNewestComments(userId, ticketId, PAGE_SIZE)
}

async function* newestCommentPages(userId, ticketId) {
  const connection = await requireConnection(userId)
  const path = `/tickets/${ticketId}/comments.json?include=users&sort=-created_at`

  for await (const page of paginate(connection, path, TICKET_COMMENT_LIMIT / PAGE_SIZE)) {
    const users = indexUsers(page.data.users)

    yield (page.data.comments || []).map(comment => toComment(comment, users))
  }
}

export async function findComment(userId, ticketId, commentId) {
  for await (const comments of newestCommentPages(userId, ticketId)) {
    const comment = comments.find(candidate => String(candidate.id) === String(commentId))

    if (comment) return comment
  }

  return null
}

export async function getCommentsSince(userId, ticketId, since) {
  const found = []

  for await (const comments of newestCommentPages(userId, ticketId)) {
    const fresh = comments.filter(comment => new Date(comment.createdAt) >= since)

    found.push(...fresh)

    if (fresh.length < comments.length) break
  }

  return found
}

export async function getTicket(userId, reference) {
  const connection = await requireConnection(userId)
  const ticketId = parseTicketId(reference, connection.subdomain)

  const [{ ticket, users: ticketUsers }, thread] = await Promise.all([
    request(connection, `/tickets/${ticketId}.json?include=users`),
    fetchComments(connection, ticketId),
  ])
  const users = new Map([...indexUsers(ticketUsers), ...thread.users])

  return {
    id: ticket.id,
    url: ticketUrl(connection.subdomain, ticket.id),
    subject: ticket.subject ?? '',
    status: ticket.status,
    priority: ticket.priority ?? null,
    tags: ticket.tags || [],
    requester: toPerson(users.get(ticket.requester_id)),
    createdAt: ticket.created_at,
    updatedAt: ticket.updated_at,
    comments: thread.comments.map(comment => toComment(comment, users)),
    ...(thread.capped ? { notice: COMMENTS_CAPPED_NOTICE } : {}),
  }
}

function parseViewId(viewId) {
  const raw = String(viewId ?? '').trim()

  if (!VIEW_ID_RE.test(raw)) {
    throw new Error(`"${raw}" is not a Zendesk view id. Use zendesk_list_views to find the id of a view by its name.`)
  }

  return raw
}

async function fetchRequesters(connection, tickets) {
  const ids = [...new Set(tickets.map(ticket => ticket.requester_id).filter(Boolean))]
  if (ids.length === 0) return new Map()

  const data = await request(connection, `/users/show_many.json?ids=${ids.join(',')}`)
  return indexUsers(data.users)
}

function toTicketSummary(ticket, requesters, subdomain) {
  return {
    id: ticket.id,
    url: ticketUrl(subdomain, ticket.id),
    subject: ticket.subject ?? '',
    requester: toPerson(requesters.get(ticket.requester_id)),
    status: ticket.status,
    updatedAt: ticket.updated_at,
  }
}

async function summarizeTickets(connection, tickets) {
  const requesters = await fetchRequesters(connection, tickets)

  return tickets.map(ticket => toTicketSummary(ticket, requesters, connection.subdomain))
}

export async function listViews(userId) {
  const connection = await requireConnection(userId)

  const views = []
  let truncated = false
  for await (const page of paginate(connection, '/views.json?active=true', MAX_VIEW_PAGES)) {
    views.push(...(page.data.views || []))
    truncated = page.hasMore
  }

  return {
    views: views.map(view => ({ id: view.id, title: view.title ?? '', personal: Boolean(view.restriction) })),
    truncated,
  }
}

export async function listViewTickets(userId, viewId, cursor = null) {
  const connection = await requireConnection(userId)
  const resolvedViewId = parseViewId(viewId)

  const data = await request(connection, pagePath(`/views/${resolvedViewId}/tickets.json`, cursor))

  return {
    viewId: resolvedViewId,
    tickets: await summarizeTickets(connection, data.tickets || []),
    truncated: Boolean(data.meta?.has_more),
    nextCursor: nextCursor(data),
  }
}

export async function searchTickets(userId, query, page = 1) {
  const connection = await requireConnection(userId)
  const trimmed = String(query ?? '').trim()

  if (!trimmed) throw new Error('A Zendesk search needs a query.')
  if (!Number.isInteger(page) || page < 1 || page > MAX_SEARCH_PAGE) throw new Error(SEARCH_PAGE_LIMIT_ERROR)

  const fullQuery = encodeURIComponent(`type:ticket ${trimmed}`)
  const data = await request(connection, `/search.json?query=${fullQuery}&per_page=${PAGE_SIZE}&page=${page}`)

  return {
    query: trimmed,
    count: data.count,
    page,
    tickets: await summarizeTickets(connection, data.results || []),
    truncated: Boolean(data.next_page),
    nextPage: data.next_page && page < MAX_SEARCH_PAGE ? page + 1 : null,
  }
}

async function postComment(userId, reference, { body, isPublic, emptyError }) {
  const connection = await requireConnection(userId)
  const ticketId = parseTicketId(reference, connection.subdomain)
  const text = redactSecrets(String(body ?? '').trim())

  if (!text) throw new Error(emptyError)

  const comment = isPublic ? { body: text, public: true } : { html_body: renderNoteHtml(text), public: false }
  const data = await request(connection, `/tickets/${ticketId}.json`, { method: 'PUT', body: { ticket: { comment } } })
  const posted = (data.audit?.events || []).find(event => event.type === 'Comment')

  return {
    ticketId: Number(ticketId),
    commentId: posted?.id ?? null,
    public: isPublic,
    url: ticketUrl(connection.subdomain, ticketId),
  }
}

export async function postInternalNote(userId, reference, body) {
  const { commentId, ...note } = await postComment(userId, reference, {
    body,
    isPublic: false,
    emptyError: 'An internal note needs a body.',
  })

  return { ...note, noteId: commentId }
}

export async function postPublicReply(userId, reference, body) {
  return postComment(userId, reference, { body, isPublic: true, emptyError: 'A reply needs a body.' })
}

export async function isConfigured(userId) {
  return isZendeskConfigured(userId)
}

import {
  SCHEDULE_INPUT_ALL,
  SCHEDULE_INPUT_EACH,
  SCHEDULE_INPUT_GMAIL,
  SCHEDULE_INPUT_ZENDESK,
  ZENDESK_OPEN_STATUSES,
} from '../constants.js'

const INPUT_MODES = [SCHEDULE_INPUT_EACH, SCHEDULE_INPUT_ALL]
const ZENDESK_TICKET_STATUSES = [...ZENDESK_OPEN_STATUSES, 'solved', 'closed']
const MAX_VIEWS = 10
const VIEW_ID_RE = /^\d{1,20}$/
const VIEW_TITLE_MAX_LENGTH = 200
const GMAIL_QUERY_MAX_LENGTH = 500

function parseView(view) {
  const id = String(view?.id ?? '')
  if (!VIEW_ID_RE.test(id)) return null

  const title = typeof view.title === 'string' ? view.title.trim().slice(0, VIEW_TITLE_MAX_LENGTH) : ''
  return { id, title }
}

function parseViews(views) {
  if (!Array.isArray(views) || views.length === 0) return { error: 'Pick at least one Zendesk view.' }
  if (views.length > MAX_VIEWS) return { error: `Pick up to ${MAX_VIEWS} Zendesk views.` }

  const parsed = views.map(parseView)
  if (parsed.some(view => !view)) return { error: 'Every Zendesk view needs its numeric id.' }

  return { value: [...new Map(parsed.map(view => [view.id, view])).values()] }
}

function parseStatuses(statuses) {
  if (!Array.isArray(statuses) || statuses.length === 0) return { error: 'Pick at least one ticket status.' }
  if (statuses.some(status => !ZENDESK_TICKET_STATUSES.includes(status))) {
    return { error: `Ticket statuses must be among: ${ZENDESK_TICKET_STATUSES.join(', ')}.` }
  }

  return { value: ZENDESK_TICKET_STATUSES.filter(status => statuses.includes(status)) }
}

function parseZendeskSettings(input) {
  const views = parseViews(input.views)
  if (views.error) return views

  const statuses = parseStatuses(input.statuses)
  if (statuses.error) return statuses

  if (typeof input.includeOtherTickets !== 'boolean') return { error: '"includeOtherTickets" must be a boolean.' }

  return {
    value: {
      source: SCHEDULE_INPUT_ZENDESK,
      views: views.value,
      statuses: statuses.value,
      includeOtherTickets: input.includeOtherTickets,
    },
  }
}

function parseGmailSettings(input) {
  const query = typeof input.query === 'string' ? input.query.trim() : ''

  if (!query) return { error: 'Write the Gmail search that finds the emails.' }
  if (query.length > GMAIL_QUERY_MAX_LENGTH) {
    return { error: `The Gmail search is too long (max ${GMAIL_QUERY_MAX_LENGTH} characters).` }
  }

  return { value: { source: SCHEDULE_INPUT_GMAIL, query } }
}

const SETTINGS_PARSERS = new Map([
  [SCHEDULE_INPUT_ZENDESK, parseZendeskSettings],
  [SCHEDULE_INPUT_GMAIL, parseGmailSettings],
])

export function parseInputSettings(input) {
  if (input === undefined || input === null) return { value: null }
  if (typeof input !== 'object' || Array.isArray(input)) return { error: 'The input must be an object.' }

  const parse = SETTINGS_PARSERS.get(input.source)
  if (typeof parse !== 'function')
    return { error: `The input source must be one of: ${[...SETTINGS_PARSERS.keys()].join(', ')}.` }
  if (!INPUT_MODES.includes(input.mode)) return { error: `The input mode must be one of: ${INPUT_MODES.join(', ')}.` }

  const parsed = parse(input)
  if (parsed.error) return parsed

  return { value: { ...parsed.value, mode: input.mode } }
}

function selectionOf(input) {
  if (!input) return ''

  const viewIds = (input.views ?? []).map(view => String(view.id)).sort()
  return JSON.stringify([input.source, viewIds, input.statuses ?? [], input.query ?? ''])
}

export function isInputSelectionChanged(previous, next) {
  return selectionOf(previous) !== selectionOf(next)
}

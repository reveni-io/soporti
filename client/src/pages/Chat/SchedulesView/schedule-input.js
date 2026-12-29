import {
  SCHEDULE_DAILY,
  SCHEDULE_EVERY_15_MINUTES,
  SCHEDULE_EVERY_30_MINUTES,
  SCHEDULE_HOURLY,
  SCHEDULE_INPUT_ALL,
  SCHEDULE_INPUT_EACH,
  SCHEDULE_INPUT_GMAIL,
  SCHEDULE_INPUT_MAX_ITEMS,
  SCHEDULE_INPUT_ZENDESK,
  SCHEDULE_MONTHLY,
  SCHEDULE_ONCE,
  SCHEDULE_WEEKDAYS,
  SCHEDULE_WEEKLY,
  YOLO_SOURCE,
  ZENDESK_TICKET_STATUS_OPTIONS,
} from '../../../constants.js'

export const INPUT_NONE = 'none'

const DEFAULT_ZENDESK_STATUSES = ['new', 'open']
const INTEGRATION_PREFIX = 'integration:'
const INPUT_NOUNS = {
  [SCHEDULE_INPUT_ZENDESK]: { one: 'ticket', many: 'tickets', label: 'Zendesk' },
  [SCHEDULE_INPUT_GMAIL]: { one: 'thread', many: 'threads', label: 'Gmail' },
}
const FIRST_LOOK_BACK = {
  [SCHEDULE_EVERY_15_MINUTES]: '15 minutes',
  [SCHEDULE_EVERY_30_MINUTES]: '30 minutes',
  [SCHEDULE_HOURLY]: 'one hour',
  [SCHEDULE_DAILY]: 'one day',
  [SCHEDULE_WEEKDAYS]: 'one day',
  [SCHEDULE_WEEKLY]: 'one week',
  [SCHEDULE_MONTHLY]: 'one month',
  [SCHEDULE_ONCE]: 'one day',
}
const NEW_INPUTS = {
  [SCHEDULE_INPUT_ZENDESK]: newZendeskInput,
  [SCHEDULE_INPUT_GMAIL]: newGmailInput,
}
const STATUS_ORDER = ZENDESK_TICKET_STATUS_OPTIONS.map(option => option.value)

function newZendeskInput(mode) {
  return {
    source: SCHEDULE_INPUT_ZENDESK,
    mode,
    views: [],
    statuses: DEFAULT_ZENDESK_STATUSES,
    includeOtherTickets: false,
  }
}

function newGmailInput(mode) {
  return { source: SCHEDULE_INPUT_GMAIL, mode, query: '' }
}

export function toggleStatus(statuses, status) {
  const next = statuses.includes(status) ? statuses.filter(entry => entry !== status) : [...statuses, status]

  return STATUS_ORDER.filter(entry => next.includes(entry))
}

export function toggleView(selected, view) {
  const id = String(view.id)
  if (selected.some(entry => entry.id === id)) return selected.filter(entry => entry.id !== id)

  return [...selected, { id, title: view.title }]
}

export function filterViews(views, query) {
  const needle = query.trim().toLowerCase()

  return views.filter(view => view.title.toLowerCase().includes(needle))
}

export function inputSourceOf(input) {
  return input?.source ?? INPUT_NONE
}

export function switchInputSource(input, source) {
  if (source === INPUT_NONE) return null
  if (input?.source === source) return input

  return NEW_INPUTS[source](input?.mode ?? SCHEDULE_INPUT_EACH)
}

export function inputNouns(input) {
  return INPUT_NOUNS[input.source]
}

export function isSameInput(first, second) {
  return JSON.stringify(first ?? null) === JSON.stringify(second ?? null)
}

export function inputProblem(input) {
  if (input?.source === SCHEDULE_INPUT_ZENDESK && input.views.length === 0) return 'Pick at least one Zendesk view.'
  if (input?.source === SCHEDULE_INPUT_ZENDESK && input.statuses.length === 0) return 'Pick at least one ticket status.'
  if (input?.source === SCHEDULE_INPUT_GMAIL && !input.query.trim()) return 'Write the Gmail search for the input.'

  return null
}

export function toInputPayload(input) {
  if (input?.source !== SCHEDULE_INPUT_GMAIL) return input

  return { ...input, query: input.query.trim() }
}

export function limitNote(input, frequency) {
  return `Up to ${SCHEDULE_INPUT_MAX_ITEMS} ${inputNouns(input).many} a run. The first run looks back ${FIRST_LOOK_BACK[frequency]}, its cadence.`
}

function itemDetail(input) {
  if (input.source === SCHEDULE_INPUT_GMAIL) return 'every message of the thread, newest first'
  if (!input.includeOtherTickets) return 'subject, requester, status and every comment, newest first'

  return 'subject, requester, status and every comment, newest first, plus what was sent to the customer in their 5 latest other tickets'
}

export function describeInputTask(input, actor) {
  if (!input) return null

  const { one, many } = inputNouns(input)
  if (input.mode === SCHEDULE_INPUT_ALL) {
    return {
      title: `What ${actor} does with all the new ${many}`,
      hint: `One run gets this prompt with every new ${one} attached under it.`,
    }
  }

  return {
    title: `What ${actor} does with each ${one}`,
    hint: `Each run gets this prompt with one ${one} attached under it: ${itemDetail(input)}. When there is nothing to do with it, ${actor} skips it.`,
  }
}

export function missingSourceNote(input, sources) {
  if (!input || sources.includes(YOLO_SOURCE) || sources.includes(`${INTEGRATION_PREFIX}${input.source}`)) return null

  const { label, many } = inputNouns(input)
  return `Pick ${label} under Sources too, so Soporti can act on the ${many} and not only read them.`
}

import {
  SCHEDULE_DAILY,
  SCHEDULE_HOURLY,
  SCHEDULE_MONTHLY,
  SCHEDULE_WEEKDAYS,
  SCHEDULE_WEEKLY,
} from '../../constants.js'
import { ROUTES } from '../../router/constants.js'

export const START_KIND = 'start'
export const SPENT_PORT = 'spent'
export const INTEGRATION_PREFIX = 'integration:'
export const LIVE_RUN_STATUSES = new Set(['running', 'waiting'])

export const BLOCK_KINDS = [
  { kind: 'start', name: 'Starts' },
  { kind: 'think', name: 'Thinks' },
  { kind: 'decide', name: 'Decides' },
  { kind: 'pause', name: 'Waits' },
  { kind: 'do', name: 'Does' },
]

export const BLOCK_TYPES = {
  zendesk_tickets: {
    kind: 'start',
    name: 'Zendesk tickets',
    hint: 'Runs with each ticket in a view',
    icon: 'headset',
    ports: ['out'],
    ref: 'ticket',
  },
  gmail_emails: {
    kind: 'start',
    name: 'New emails',
    hint: 'Runs with each Gmail email that matches a search',
    icon: 'gmail',
    brand: true,
    ports: ['out'],
    ref: 'email',
  },
  schedule: {
    kind: 'start',
    name: 'Schedule',
    hint: 'At a time, in your time zone',
    icon: 'clock',
    ports: ['out'],
    ref: 'run',
  },
  agent: {
    kind: 'think',
    name: 'Agent',
    hint: 'Reads your sources and answers with the fields you ask for',
    icon: 'bot',
    ports: ['out'],
    ref: 'agent',
  },
  bot: {
    kind: 'think',
    name: 'Ask a bot',
    hint: 'Hands the work to one of your bots, with its memory',
    icon: 'bot',
    ports: ['out'],
    ref: 'bot',
  },
  condition: {
    kind: 'decide',
    name: 'If / else',
    hint: 'Compares a field and picks a line. It calls no model.',
    icon: 'help-circle',
    ports: ['yes', 'no'],
    ref: 'check',
  },
  guard: {
    kind: 'decide',
    name: 'Guard',
    hint: 'A guard checks the text before it goes on, and it passes or warns',
    icon: 'shield',
    ports: ['pass', 'warn'],
    ref: 'guard',
  },
  approval: {
    kind: 'pause',
    name: 'Ask for a yes',
    hint: 'Shows someone what is about to go out, and they can edit it',
    icon: 'check',
    ports: ['yes', 'no'],
    ref: 'approval',
  },
  question: {
    kind: 'pause',
    name: 'Ask a question',
    hint: 'Someone writes the answer and the next blocks use it',
    icon: 'help-center',
    ports: ['out'],
    ref: 'question',
  },
  wait: {
    kind: 'pause',
    name: 'Wait',
    hint: 'Goes on after some time',
    icon: 'clock',
    ports: ['out'],
    ref: 'wait',
  },
  slack_message: {
    kind: 'do',
    name: 'Slack message',
    hint: 'Posts in a channel as the bot',
    icon: 'compose',
    ports: ['out'],
    ref: 'slack',
  },
  zendesk_note: {
    kind: 'do',
    name: 'Zendesk note',
    hint: 'Leaves an internal note in the ticket',
    icon: 'edit',
    ports: ['out'],
    ref: 'note',
  },
  shortcut_story: {
    kind: 'do',
    name: 'Shortcut story',
    hint: 'Files a story or comments on one, in your name',
    icon: 'shortcut',
    brand: true,
    ports: ['out'],
    ref: 'story',
  },
  gmail_reply: {
    kind: 'do',
    name: 'Gmail reply',
    hint: 'Answers the email that started the flow, as a draft or sent',
    icon: 'gmail',
    brand: true,
    ports: ['out'],
    ref: 'reply',
  },
  gmail_label: {
    kind: 'do',
    name: 'Gmail label',
    hint: 'Puts a label on the email that started the flow',
    icon: 'gmail',
    brand: true,
    ports: ['out'],
    ref: 'label',
  },
}

const TIME_FORMAT = { dateStyle: 'medium', timeStyle: 'short' }

export const REPEATS = {
  [SCHEDULE_HOURLY]: 'Every hour',
  [SCHEDULE_DAILY]: 'Every day',
  [SCHEDULE_WEEKDAYS]: 'Weekdays',
  [SCHEDULE_WEEKLY]: 'Every week',
  [SCHEDULE_MONTHLY]: 'Every month',
}

const START_DESCRIPTIONS = {
  zendesk_tickets: values => `Zendesk, ${values.view?.title || 'no view yet'}`,
  gmail_emails: values => `Gmail, ${values.query || 'no search yet'}`,
  schedule: values => `${REPEATS[values.repeats] ?? REPEATS.hourly} at ${values.at || '--:--'}`,
}

export function flowPath(id) {
  return ROUTES.FLOW.replace(':flowId', id)
}

export function flowAskPath(id) {
  return ROUTES.FLOW_ASK.replace(':askId', id)
}

export function formatWhen(iso) {
  return new Date(iso).toLocaleString([], TIME_FORMAT)
}

export function askHeadline(ask) {
  return ask.kind === 'approval' ? ask.title : ask.text
}

export function flowRunsPath(id) {
  return ROUTES.FLOW_RUNS.replace(':flowId', id)
}

export function startsFromTicket(graph) {
  return graph.blocks.some(block => block.type === 'zendesk_tickets')
}

export function isStartBlock(block) {
  return BLOCK_TYPES[block.type]?.kind === START_KIND
}

export function startTypeOf(graph) {
  return graph.blocks.find(isStartBlock)?.type ?? null
}

export function describeStart(graph) {
  const start = graph.blocks.find(isStartBlock)

  if (!start) return 'Nothing yet'

  return START_DESCRIPTIONS[start.type](start.values ?? {})
}

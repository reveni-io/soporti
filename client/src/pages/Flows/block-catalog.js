import {
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_ASK_APPROVAL,
  FLOW_BOT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_GMAIL_LABEL_BLOCK,
  FLOW_GMAIL_REPLY_BLOCK,
  FLOW_GUARD_BLOCK,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_PASS_PORT,
  FLOW_QUESTION_BLOCK,
  FLOW_RUN_PARAM,
  FLOW_REPEATS,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SHORTCUT_STORY_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_DECIDE_KIND,
  FLOW_DO_KIND,
  FLOW_NEW_EMAILS_TITLE,
  FLOW_PAUSE_KIND,
  FLOW_START_KIND,
  FLOW_THINK_KIND,
  FLOW_WAIT_BLOCK,
  FLOW_ZENDESK_TICKETS_TITLE,
  FLOW_WARN_PORT,
  FLOW_YES_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
  SCHEDULE_HOURLY,
} from '../../constants.js'
import { ROUTES } from '../../router/constants.js'

const TIME_FORMAT = { dateStyle: 'medium', timeStyle: 'short' }

const NO_VIEW = 'no view yet'
const NO_SEARCH = 'no search yet'
const NO_TIME = '--:--'
const NO_START = 'Nothing yet'

const GMAIL_ICON = 'gmail'
const CLOCK_ICON = 'clock'
const BOT_ICON = 'bot'

const FLOW_ID_PARAM = ':flowId'
const ASK_ID_PARAM = ':askId'

const START_DESCRIPTIONS = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: describeZendeskStart,
  [FLOW_GMAIL_EMAILS_BLOCK]: describeGmailStart,
  [FLOW_SCHEDULE_BLOCK]: describeScheduleStart,
}

function describeZendeskStart(values) {
  return `Zendesk, ${values.view?.title || NO_VIEW}`
}

function describeGmailStart(values) {
  return `Gmail, ${values.query || NO_SEARCH}`
}

function describeScheduleStart(values) {
  const repeat = FLOW_REPEATS[values.repeats] ?? FLOW_REPEATS[SCHEDULE_HOURLY]

  return `${repeat} at ${values.at || NO_TIME}`
}

export const BLOCK_KINDS = [
  { kind: FLOW_START_KIND, name: 'Starts', about: 'Starts the flow. A flow has one of these.' },
  {
    kind: FLOW_THINK_KIND,
    name: 'Thinks',
    about: 'Only reads. Writing anywhere is the job of the blocks that do things.',
  },
  { kind: FLOW_DECIDE_KIND, name: 'Decides', about: 'Chooses which line the flow follows.' },
  { kind: FLOW_PAUSE_KIND, name: 'Waits', about: 'The flow stops here and goes on later, even days later.' },
  { kind: FLOW_DO_KIND, name: 'Does', about: 'Writes outside Soporti, with exactly this text.' },
]

export const BLOCK_TYPES = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: {
    kind: FLOW_START_KIND,
    name: FLOW_ZENDESK_TICKETS_TITLE,
    hint: 'Runs with each ticket in a view',
    icon: 'headset',
    ports: [FLOW_OUT_PORT],
    ref: 'ticket',
  },
  [FLOW_GMAIL_EMAILS_BLOCK]: {
    kind: FLOW_START_KIND,
    name: FLOW_NEW_EMAILS_TITLE,
    hint: 'Runs with each Gmail email that matches a search',
    icon: GMAIL_ICON,
    brand: true,
    ports: [FLOW_OUT_PORT],
    ref: 'email',
  },
  [FLOW_SCHEDULE_BLOCK]: {
    kind: FLOW_START_KIND,
    name: 'Schedule',
    hint: 'At a time, in your time zone',
    icon: CLOCK_ICON,
    ports: [FLOW_OUT_PORT],
    ref: 'run',
  },
  [FLOW_AGENT_BLOCK]: {
    kind: FLOW_THINK_KIND,
    name: 'Agent',
    hint: 'Reads your sources and answers with the fields you ask for',
    icon: BOT_ICON,
    ports: [FLOW_OUT_PORT],
    ref: 'agent',
  },
  [FLOW_BOT_BLOCK]: {
    kind: FLOW_THINK_KIND,
    name: 'Ask a bot',
    hint: 'Hands the work to one of your bots, with its memory',
    icon: BOT_ICON,
    ports: [FLOW_OUT_PORT],
    ref: 'bot',
  },
  [FLOW_CONDITION_BLOCK]: {
    kind: FLOW_DECIDE_KIND,
    name: 'If / else',
    hint: 'Compares a field and picks a line. It calls no model.',
    icon: 'help-circle',
    ports: [FLOW_YES_PORT, FLOW_NO_PORT],
    ref: 'check',
  },
  [FLOW_GUARD_BLOCK]: {
    kind: FLOW_DECIDE_KIND,
    name: 'Guard',
    hint: 'A guard checks the text before it goes on, and it passes or warns',
    icon: 'shield',
    ports: [FLOW_PASS_PORT, FLOW_WARN_PORT],
    ref: 'guard',
  },
  [FLOW_APPROVAL_BLOCK]: {
    kind: FLOW_PAUSE_KIND,
    name: 'Ask for a yes',
    hint: 'Shows someone what is about to go out, and they can edit it',
    icon: 'check',
    ports: [FLOW_YES_PORT, FLOW_NO_PORT],
    ref: 'approval',
  },
  [FLOW_QUESTION_BLOCK]: {
    kind: FLOW_PAUSE_KIND,
    name: 'Ask a question',
    hint: 'Someone writes the answer and the next blocks use it',
    icon: 'help-center',
    ports: [FLOW_OUT_PORT],
    ref: 'question',
  },
  [FLOW_WAIT_BLOCK]: {
    kind: FLOW_PAUSE_KIND,
    name: 'Wait',
    hint: 'Goes on after some time',
    icon: CLOCK_ICON,
    ports: [FLOW_OUT_PORT],
    ref: 'wait',
  },
  [FLOW_SLACK_MESSAGE_BLOCK]: {
    kind: FLOW_DO_KIND,
    name: 'Slack message',
    hint: 'Posts in a channel as the bot',
    icon: 'compose',
    ports: [FLOW_OUT_PORT],
    ref: 'slack',
  },
  [FLOW_ZENDESK_NOTE_BLOCK]: {
    kind: FLOW_DO_KIND,
    name: 'Zendesk note',
    hint: 'Leaves an internal note in the ticket',
    icon: 'edit',
    ports: [FLOW_OUT_PORT],
    ref: 'note',
  },
  [FLOW_SHORTCUT_STORY_BLOCK]: {
    kind: FLOW_DO_KIND,
    name: 'Shortcut story',
    hint: 'Files a story or comments on one, in your name',
    icon: 'shortcut',
    brand: true,
    ports: [FLOW_OUT_PORT],
    ref: 'story',
  },
  [FLOW_GMAIL_REPLY_BLOCK]: {
    kind: FLOW_DO_KIND,
    name: 'Gmail reply',
    hint: 'Answers the email that started the flow, as a draft or sent',
    icon: GMAIL_ICON,
    brand: true,
    ports: [FLOW_OUT_PORT],
    ref: 'reply',
  },
  [FLOW_GMAIL_LABEL_BLOCK]: {
    kind: FLOW_DO_KIND,
    name: 'Gmail label',
    hint: 'Puts a label on the email that started the flow',
    icon: GMAIL_ICON,
    brand: true,
    ports: [FLOW_OUT_PORT],
    ref: 'label',
  },
}

export function paletteKinds(isNext) {
  return isNext ? BLOCK_KINDS.filter(group => group.kind !== FLOW_START_KIND) : BLOCK_KINDS
}

export function blockTypesOfKind(kind) {
  return Object.entries(BLOCK_TYPES).filter(([, definition]) => definition.kind === kind)
}

export function flowPath(id) {
  return ROUTES.FLOW.replace(FLOW_ID_PARAM, id)
}

export function flowAskPath(id) {
  return ROUTES.FLOW_ASK.replace(ASK_ID_PARAM, id)
}

export function formatWhen(iso) {
  return new Date(iso).toLocaleString([], TIME_FORMAT)
}

export function askHeadline(ask) {
  return ask.kind === FLOW_ASK_APPROVAL ? ask.title : ask.text
}

export function flowRunsPath(id) {
  return ROUTES.FLOW_RUNS.replace(FLOW_ID_PARAM, id)
}

export function flowRunPath(flowId, runId) {
  return `${flowRunsPath(flowId)}?${new URLSearchParams({ [FLOW_RUN_PARAM]: runId })}`
}

export function startsFromTicket(graph) {
  return graph.blocks.some(block => block.type === FLOW_ZENDESK_TICKETS_BLOCK)
}

export function isStartBlock(block) {
  return BLOCK_TYPES[block.type]?.kind === FLOW_START_KIND
}

export function startTypeOf(graph) {
  return graph.blocks.find(isStartBlock)?.type ?? null
}

export function describeStart(graph) {
  const start = graph.blocks.find(isStartBlock)

  if (!start) return NO_START

  return START_DESCRIPTIONS[start.type](start.values ?? {})
}

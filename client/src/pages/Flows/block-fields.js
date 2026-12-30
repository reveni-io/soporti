import {
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_BOT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_EACH_MESSAGE_MODE,
  FLOW_FIRST_DAY,
  FLOW_GMAIL_DRAFT,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_GMAIL_LABEL_BLOCK,
  FLOW_GMAIL_REPLY_BLOCK,
  FLOW_GMAIL_SEND,
  FLOW_GUARD_BLOCK,
  FLOW_INTEGRATION_PREFIX,
  FLOW_OPERATOR_CONTAINS,
  FLOW_OPERATOR_IS,
  FLOW_OPERATOR_IS_NOT,
  FLOW_QUESTION_BLOCK,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SHORTCUT_BUG,
  FLOW_SHORTCUT_COMMENT,
  FLOW_SHORTCUT_FEATURE,
  FLOW_SHORTCUT_STORY_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_THREAD_MODE,
  FLOW_TICKET_MODE,
  FLOW_TIME_DAY,
  FLOW_TIME_HOUR,
  FLOW_TIME_NONE,
  FLOW_TIME_TEN_MINUTES,
  FLOW_TIME_WEEK,
  FLOW_WAIT_BLOCK,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
  SCHEDULE_MONTHLY,
  SCHEDULE_WEEKLY,
  WEEKDAY_LABELS,
} from '../../constants.js'
import { REPEATS } from './block-catalog.js'

const WAIT_OPTIONS = [
  { value: FLOW_TIME_DAY, name: '1 day' },
  { value: FLOW_TIME_HOUR, name: '1 hour' },
  { value: FLOW_TIME_NONE, name: 'No limit' },
]
export const WAIT_TIMES = [
  { value: FLOW_TIME_TEN_MINUTES, name: '10 minutes' },
  { value: FLOW_TIME_HOUR, name: '1 hour' },
  { value: FLOW_TIME_DAY, name: '1 day' },
  { value: FLOW_TIME_WEEK, name: '1 week' },
]
const MODE_OPTIONS = [
  { value: FLOW_TICKET_MODE, name: 'Once per ticket' },
  { value: FLOW_EACH_MESSAGE_MODE, name: 'Each time the customer writes' },
]
const GMAIL_MODE_OPTIONS = [
  { value: FLOW_THREAD_MODE, name: 'Once per conversation' },
  { value: FLOW_EACH_MESSAGE_MODE, name: 'Each new email' },
]
const GMAIL_ACTION_OPTIONS = [
  { value: FLOW_GMAIL_DRAFT, name: 'Save a draft' },
  { value: FLOW_GMAIL_SEND, name: 'Send it' },
]
const OPERATOR_OPTIONS = [
  { value: FLOW_OPERATOR_IS, name: 'is' },
  { value: FLOW_OPERATOR_IS_NOT, name: 'is not' },
  { value: FLOW_OPERATOR_CONTAINS, name: 'contains' },
]
const SHORTCUT_OPTIONS = [
  { value: FLOW_SHORTCUT_BUG, name: 'New bug' },
  { value: FLOW_SHORTCUT_FEATURE, name: 'New feature' },
  { value: FLOW_SHORTCUT_COMMENT, name: 'Comment on a story' },
]
const DAY_REPEATS = new Set([SCHEDULE_WEEKLY, SCHEDULE_MONTHLY])
const LAST_WEEKDAY = WEEKDAY_LABELS.length - 1
const DAY_OUT_OF_RANGE = {
  [SCHEDULE_WEEKLY]: day => day > LAST_WEEKDAY,
  [SCHEDULE_MONTHLY]: day => day < FLOW_FIRST_DAY,
}
const REPEAT_OPTIONS = Object.entries(REPEATS).map(([value, name]) => ({ value, name }))
const WHO_HELP = 'The email they sign in to Soporti with. Leave it empty to answer yourself.'
const TICKET_FIELDS = ['id', 'url', 'subject', 'customer', 'body']
const EMAIL_FIELDS = ['id', 'url', 'subject', 'from', 'body']
const AGENT_OUTPUT = 'answer'
const MAX_OUTPUTS = 3
const OUTPUT_NAME_BASE = 'field_'
const MAIN_FIELDS = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: 'body',
  [FLOW_GMAIL_EMAILS_BLOCK]: 'body',
  [FLOW_SCHEDULE_BLOCK]: 'since',
}
const REFERENCE_RE = /^@([a-z0-9_]+)\.([a-z0-9_]+)$/
const DATA_ABOUT = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: {
    id: 'the ticket number',
    url: 'the link to the ticket',
    subject: 'the ticket subject',
    customer: 'the name of the customer',
    body: 'the last message of the customer',
  },
  [FLOW_GMAIL_EMAILS_BLOCK]: {
    id: 'the id of the conversation',
    url: 'the link to the conversation',
    subject: 'the subject of the conversation',
    from: 'who sent the newest email',
    body: 'the newest email',
  },
  [FLOW_SCHEDULE_BLOCK]: { at: 'when this run was due', since: 'when the run before was due, empty the first time' },
  [FLOW_BOT_BLOCK]: { answer: 'the answer of the bot' },
  [FLOW_GUARD_BLOCK]: { warnings: 'what the guard warned about' },
  [FLOW_APPROVAL_BLOCK]: { text: 'the text they said yes to, with their changes' },
  [FLOW_QUESTION_BLOCK]: { answer: 'their answer' },
  [FLOW_SLACK_MESSAGE_BLOCK]: { link: 'the link to the message' },
  [FLOW_ZENDESK_NOTE_BLOCK]: { link: 'the link to the note' },
  [FLOW_SHORTCUT_STORY_BLOCK]: { id: 'the story number', link: 'the link to the story' },
  [FLOW_GMAIL_REPLY_BLOCK]: { link: 'the link to the email' },
  [FLOW_GMAIL_LABEL_BLOCK]: { link: 'the link to the email' },
}
const BLOCK_FIELDS = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: [
    { key: 'view', label: 'View', kind: 'view' },
    {
      key: 'mode',
      label: 'Run the flow',
      kind: 'pick',
      options: MODE_OPTIONS,
      help: 'Once per ticket: later replies in that ticket don’t start it again.',
    },
  ],
  [FLOW_GMAIL_EMAILS_BLOCK]: [
    {
      key: 'query',
      label: 'Gmail search',
      kind: 'text',
      help: 'Like label:legal. Every 5 minutes Soporti looks in your Gmail for new emails that match.',
    },
    {
      key: 'mode',
      label: 'Run the flow',
      kind: 'pick',
      options: GMAIL_MODE_OPTIONS,
      help: 'Once per conversation: later emails in it don’t start the flow again.',
    },
  ],
  [FLOW_SCHEDULE_BLOCK]: [
    { key: 'repeats', label: 'Repeats', kind: 'pick', options: REPEAT_OPTIONS, update: pickRepeats },
    { key: 'day', label: 'Day', kind: 'day', shown: values => DAY_REPEATS.has(values.repeats) },
    { key: 'at', label: 'At', kind: 'time' },
    { key: 'timezone', label: 'Time zone', kind: 'text', help: 'Like Europe/Madrid.' },
  ],
  [FLOW_AGENT_BLOCK]: [
    { key: 'prompt', label: 'What it has to do', kind: 'area' },
    {
      key: 'sources',
      label: 'Can read',
      kind: 'sources',
      help: 'It can read every source. Turn off the ones it does not need.',
      isAdvanced: true,
    },
    {
      key: 'outputs',
      label: 'Gives back',
      kind: 'outputs',
      help: 'The blocks after this one can use these fields.',
      isAdvanced: true,
    },
  ],
  [FLOW_BOT_BLOCK]: [
    { key: 'bot', label: 'Bot', kind: 'bot', help: 'Its answer lands in its chat too, like any request.' },
    { key: 'prompt', label: 'Request', kind: 'area' },
  ],
  [FLOW_CONDITION_BLOCK]: [
    { key: 'field', label: 'Look at', kind: 'ref' },
    { key: 'operator', label: 'Check', kind: 'pick', options: OPERATOR_OPTIONS },
    { key: 'value', label: 'Value', kind: 'text', help: 'Compares text. It never calls a model.' },
  ],
  [FLOW_GUARD_BLOCK]: [
    { key: 'guard', label: 'Guard', kind: 'guard', help: 'The guards an admin set up in Jev.' },
    {
      key: 'text',
      label: 'Text to check',
      kind: 'area',
      help: 'Warns goes where it should not go out yet, like back to the agent that wrote it.',
    },
  ],
  [FLOW_APPROVAL_BLOCK]: pauseFields('What they see', 'With no answer in time, it counts as a No.'),
  [FLOW_QUESTION_BLOCK]: pauseFields('Question', 'With no answer in time, the run stops and tells you.'),
  [FLOW_WAIT_BLOCK]: [
    {
      key: 'time',
      label: 'Wait for',
      kind: 'pick',
      options: WAIT_TIMES,
      help: 'The run waits here, then goes on. Soporti checks every 5 minutes, so it can go on a few minutes later.',
    },
  ],
  [FLOW_SLACK_MESSAGE_BLOCK]: [
    { key: 'channel', label: 'Channel', kind: 'text', help: 'The Soporti bot has to be in the channel.' },
    { key: 'text', label: 'Message', kind: 'area' },
  ],
  [FLOW_ZENDESK_NOTE_BLOCK]: [{ key: 'text', label: 'Note', kind: 'area' }],
  [FLOW_SHORTCUT_STORY_BLOCK]: [
    { key: 'how', label: 'What to do', kind: 'pick', options: SHORTCUT_OPTIONS },
    { key: 'team', label: 'Team', kind: 'team', shown: values => values.how !== FLOW_SHORTCUT_COMMENT },
    {
      key: 'story',
      label: 'Story',
      kind: 'text',
      help: 'Its number or link, or a field like @triage.story.',
      shown: values => values.how === FLOW_SHORTCUT_COMMENT,
    },
    {
      key: 'text',
      label: 'Text',
      kind: 'area',
      help: 'For a new story, the first line is its title and the rest its description.',
    },
  ],
  [FLOW_GMAIL_REPLY_BLOCK]: [
    {
      key: 'how',
      label: 'What to do',
      kind: 'pick',
      options: GMAIL_ACTION_OPTIONS,
      help: 'It answers the email that started the flow, from your Gmail. To send what an earlier block wrote, put an Ask for a yes on the way to it, after any agent or bot whose fields it sends.',
    },
    { key: 'text', label: 'Email', kind: 'area' },
  ],
  [FLOW_GMAIL_LABEL_BLOCK]: [
    {
      key: 'label',
      label: 'Label',
      kind: 'text',
      help: 'A label your Gmail already has, or a field like @triage.label.',
    },
    {
      key: 'remove',
      label: 'Take off',
      kind: 'area',
      help: 'Labels to take off the email, one per line. The one it puts is never taken off.',
    },
  ],
}
const GIVES = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: () => TICKET_FIELDS,
  [FLOW_GMAIL_EMAILS_BLOCK]: () => EMAIL_FIELDS,
  [FLOW_SCHEDULE_BLOCK]: () => ['at', 'since'],
  [FLOW_AGENT_BLOCK]: values => values.outputs ?? [],
  [FLOW_BOT_BLOCK]: () => ['answer'],
  [FLOW_CONDITION_BLOCK]: () => [],
  [FLOW_GUARD_BLOCK]: () => ['warnings'],
  [FLOW_APPROVAL_BLOCK]: () => ['text'],
  [FLOW_QUESTION_BLOCK]: () => ['answer'],
  [FLOW_WAIT_BLOCK]: () => [],
  [FLOW_SLACK_MESSAGE_BLOCK]: () => ['link'],
  [FLOW_ZENDESK_NOTE_BLOCK]: () => ['link'],
  [FLOW_SHORTCUT_STORY_BLOCK]: () => ['id', 'link'],
  [FLOW_GMAIL_REPLY_BLOCK]: () => ['link'],
  [FLOW_GMAIL_LABEL_BLOCK]: () => ['link'],
}
const INITIAL_VALUES = {
  [FLOW_AGENT_BLOCK]: previousData => ({ prompt: previousData, outputs: [AGENT_OUTPUT] }),
  [FLOW_WAIT_BLOCK]: () => ({ time: FLOW_TIME_DAY }),
  [FLOW_SCHEDULE_BLOCK]: () => ({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
}

function pickRepeats(values, repeats) {
  const isOutOfRange = DAY_OUT_OF_RANGE[repeats]?.(values.day) ?? false

  return isOutOfRange ? { ...values, repeats, day: FLOW_FIRST_DAY } : { ...values, repeats }
}

function pauseFields(textLabel, lateHelp) {
  return [
    { key: 'who', label: 'Who answers', kind: 'text', help: WHO_HELP },
    { key: 'text', label: textLabel, kind: 'area' },
    { key: 'wait', label: 'Wait for', kind: 'pick', options: WAIT_OPTIONS, help: lateHelp },
  ]
}

function mainReference(block) {
  const field = MAIN_FIELDS[block.type] ?? GIVES[block.type](block.values ?? {})[0]

  return field ? `@${block.ref}.${field}` : ''
}

export function sourceChoices(integrations, picked) {
  const options = integrations
    .filter(integration => integration.selectable)
    .map(integration => ({ value: `${FLOW_INTEGRATION_PREFIX}${integration.id}`, name: integration.name }))
  const allSources = options.map(option => option.value)

  return { options, allSources, on: picked.length > 0 ? picked : allSources }
}

export function nextOutputName(names) {
  if (names.length >= MAX_OUTPUTS) return null

  const candidates = Array.from({ length: MAX_OUTPUTS + 1 }, (_, at) => `${OUTPUT_NAME_BASE}${at + 1}`)

  return candidates.find(name => !names.includes(name))
}

export function toggleSource(on, { source, allSources }) {
  const next = on.includes(source) ? on.filter(other => other !== source) : [...on, source]

  if (next.length === 0) return null

  return next.length === allSources.length ? [] : next
}

export function dataBefore(blockId, graph) {
  const seen = new Set()
  let current = graph.blocks.find(block => block.id === blockId)

  while (current && !seen.has(current.id)) {
    const reference = mainReference(current)

    if (reference) return reference

    seen.add(current.id)

    const incoming = graph.lines.find(line => line.to === current.id && !line.max)

    current = incoming ? graph.blocks.find(block => block.id === incoming.from) : null
  }

  return ''
}

export function fieldsOf(type) {
  return BLOCK_FIELDS[type]
}

export function initialValues(type, previousData = '') {
  return INITIAL_VALUES[type]?.(previousData) ?? {}
}

export function describeData(reference, blocks) {
  const [, ref, field] = reference.match(REFERENCE_RE) ?? []
  const block = blocks.find(other => other.ref === ref)

  if (!block) return ''

  return DATA_ABOUT[block.type]?.[field] ?? `what “${block.title}” gives back as ${field}`
}

function reachedFrom(lines, id) {
  const found = new Set()
  let edge = [id]

  while (edge.length > 0) {
    const incoming = lines.filter(line => !line.max && edge.includes(line.to) && !found.has(line.from))

    edge = [...new Set(incoming.map(line => line.from))]
    edge.forEach(from => found.add(from))
  }

  return found
}

export function dataFor(block, graph) {
  const earlier = reachedFrom(graph.lines, block.id)
  const loopsIn = graph.lines.filter(line => line.max && (line.to === block.id || earlier.has(line.to)))

  loopsIn.forEach(line => [line.from, ...reachedFrom(graph.lines, line.from)].forEach(id => earlier.add(id)))
  earlier.delete(block.id)

  return graph.blocks
    .filter(other => earlier.has(other.id))
    .flatMap(other => GIVES[other.type](other.values ?? {}).map(field => `@${other.ref}.${field}`))
}

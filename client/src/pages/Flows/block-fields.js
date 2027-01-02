import {
  BROWSER_TIMEZONE,
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_AREA_FIELD,
  FLOW_BODY_FIELD,
  FLOW_BOT_BLOCK,
  FLOW_BOT_FIELD,
  FLOW_CHECK_MINUTES,
  FLOW_CONDITION_BLOCK,
  FLOW_CUSTOMER_FIELD,
  FLOW_DAY_FIELD,
  FLOW_EACH_MESSAGE_MODE,
  FLOW_FIRST_DAY,
  FLOW_GMAIL_DRAFT,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_GMAIL_LABEL_BLOCK,
  FLOW_GMAIL_REPLY_BLOCK,
  FLOW_GMAIL_SEND,
  FLOW_GUARD_BLOCK,
  FLOW_GUARD_FIELD,
  FLOW_INTEGRATION_PREFIX,
  FLOW_OPERATOR_CONTAINS,
  FLOW_OPERATOR_IS,
  FLOW_OPERATOR_IS_NOT,
  FLOW_OUTPUTS_FIELD,
  FLOW_PICK_FIELD,
  FLOW_QUESTION_BLOCK,
  FLOW_REFERENCE_PATTERN,
  FLOW_REFERENCE_PREFIX,
  FLOW_REF_FIELD,
  FLOW_REPEATS,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SHORTCUT_BUG,
  FLOW_SHORTCUT_COMMENT,
  FLOW_SHORTCUT_FEATURE,
  FLOW_SHORTCUT_STORY_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_SOURCES_FIELD,
  FLOW_SUBJECT_FIELD,
  FLOW_TEAM_FIELD,
  FLOW_TEXT_FIELD,
  FLOW_THREAD_MODE,
  FLOW_TICKET_MODE,
  FLOW_TIME_DAY,
  FLOW_TIME_FIELD,
  FLOW_TIME_HOUR,
  FLOW_TIME_NONE,
  FLOW_VIEW_FIELD,
  FLOW_WAIT_BLOCK,
  FLOW_WAIT_TIMES,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
  SCHEDULE_MONTHLY,
  SCHEDULE_WEEKLY,
} from '../../constants.js'

const FLOW_MAX_OUTPUTS = 3

const ID_DATA = 'id'
const URL_DATA = 'url'
const FROM_DATA = 'from'
const AT_DATA = 'at'
const SINCE_DATA = 'since'
const ANSWER_DATA = 'answer'
const WARNINGS_DATA = 'warnings'
const TEXT_DATA = 'text'
const LINK_DATA = 'link'

const WAIT_LIMITS = [FLOW_TIME_DAY, FLOW_TIME_HOUR]
const WAIT_OPTIONS = [
  ...WAIT_LIMITS.map(limit => FLOW_WAIT_TIMES.find(time => time.value === limit)),
  { value: FLOW_TIME_NONE, name: 'No limit' },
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
const REPEAT_OPTIONS = Object.entries(FLOW_REPEATS).map(([value, name]) => ({ value, name }))

const RUN_THE_FLOW_LABEL = 'Run the flow'
const WAIT_FOR_LABEL = 'Wait for'
const WHAT_TO_DO_LABEL = 'What to do'

const WHO_HELP = 'The email they sign in to Soporti with. Leave it empty to answer yourself.'
const NOT_AN_EMAIL = 'Not a whole email address yet, so it is not saved.'
const NOT_A_TIME_ZONE = 'Not a time zone yet, so it is not saved.'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const TICKET_FIELDS = [ID_DATA, URL_DATA, FLOW_SUBJECT_FIELD, FLOW_CUSTOMER_FIELD, FLOW_BODY_FIELD]
const EMAIL_FIELDS = [ID_DATA, URL_DATA, FLOW_SUBJECT_FIELD, FROM_DATA, FLOW_BODY_FIELD]

const OUTPUT_NAME_BASE = 'field_'

const MAIN_FIELDS = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: FLOW_BODY_FIELD,
  [FLOW_GMAIL_EMAILS_BLOCK]: FLOW_BODY_FIELD,
  [FLOW_SCHEDULE_BLOCK]: SINCE_DATA,
}

const REFERENCE_RE = new RegExp(`^${FLOW_REFERENCE_PATTERN}$`)

const DATA_ABOUT = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: {
    [ID_DATA]: 'the ticket number',
    [URL_DATA]: 'the link to the ticket',
    [FLOW_SUBJECT_FIELD]: 'the ticket subject',
    [FLOW_CUSTOMER_FIELD]: 'the name of the customer',
    [FLOW_BODY_FIELD]: 'the message of the customer that started the run',
  },
  [FLOW_GMAIL_EMAILS_BLOCK]: {
    [ID_DATA]: 'the id of the conversation',
    [URL_DATA]: 'the link to the conversation',
    [FLOW_SUBJECT_FIELD]: 'the subject of the conversation',
    [FROM_DATA]: 'who sent the newest email',
    [FLOW_BODY_FIELD]: 'the newest email',
  },
  [FLOW_SCHEDULE_BLOCK]: {
    [AT_DATA]: 'when this run was due',
    [SINCE_DATA]:
      'when the scheduled run before started, or when the flow was turned on or its start changed; empty in a test or a run by hand',
  },
  [FLOW_BOT_BLOCK]: { [ANSWER_DATA]: 'the answer of the bot' },
  [FLOW_GUARD_BLOCK]: { [WARNINGS_DATA]: 'what the guard warned about' },
  [FLOW_APPROVAL_BLOCK]: { [TEXT_DATA]: 'the text they said yes to, with their changes' },
  [FLOW_QUESTION_BLOCK]: { [ANSWER_DATA]: 'their answer' },
  [FLOW_SLACK_MESSAGE_BLOCK]: { [LINK_DATA]: 'the link to the message' },
  [FLOW_ZENDESK_NOTE_BLOCK]: { [LINK_DATA]: 'the link to the note' },
  [FLOW_SHORTCUT_STORY_BLOCK]: { [ID_DATA]: 'the story number', [LINK_DATA]: 'the link to the story' },
  [FLOW_GMAIL_REPLY_BLOCK]: { [LINK_DATA]: 'the link to the email' },
  [FLOW_GMAIL_LABEL_BLOCK]: { [LINK_DATA]: 'the link to the email' },
}

const BLOCK_FIELDS = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: [
    { key: 'view', label: 'View', kind: FLOW_VIEW_FIELD },
    {
      key: 'mode',
      label: RUN_THE_FLOW_LABEL,
      kind: FLOW_PICK_FIELD,
      options: MODE_OPTIONS,
      help: 'Once per ticket: later replies in that ticket don’t start it again.',
    },
  ],
  [FLOW_GMAIL_EMAILS_BLOCK]: [
    {
      key: 'query',
      label: 'Gmail search',
      kind: FLOW_TEXT_FIELD,
      help: `Like label:legal. Every ${FLOW_CHECK_MINUTES} minutes Soporti looks in your Gmail for new emails that match.`,
    },
    {
      key: 'mode',
      label: RUN_THE_FLOW_LABEL,
      kind: FLOW_PICK_FIELD,
      options: GMAIL_MODE_OPTIONS,
      help: 'Once per conversation: later emails in it don’t start the flow again.',
    },
  ],
  [FLOW_SCHEDULE_BLOCK]: [
    { key: 'repeats', label: 'Repeats', kind: FLOW_PICK_FIELD, options: REPEAT_OPTIONS, update: pickRepeats },
    { key: 'day', label: 'Day', kind: FLOW_DAY_FIELD, shown: values => DAY_REPEATS.has(values.repeats) },
    { key: 'at', label: 'At', kind: FLOW_TIME_FIELD },
    {
      key: 'timezone',
      label: 'Time zone',
      kind: FLOW_TEXT_FIELD,
      help: 'Like Europe/Madrid.',
      isValid: isTimeZoneOrEmpty,
      invalidHelp: NOT_A_TIME_ZONE,
    },
  ],
  [FLOW_AGENT_BLOCK]: [
    { key: 'prompt', label: 'What it has to do', kind: FLOW_AREA_FIELD },
    {
      key: 'sources',
      label: 'Can read',
      kind: FLOW_SOURCES_FIELD,
      help: 'It can read every source. Turn off the ones it does not need.',
      isAdvanced: true,
    },
    {
      key: 'outputs',
      label: 'Gives back',
      kind: FLOW_OUTPUTS_FIELD,
      help: 'The blocks after this one can use these fields.',
      isAdvanced: true,
    },
  ],
  [FLOW_BOT_BLOCK]: [
    { key: 'bot', label: 'Bot', kind: FLOW_BOT_FIELD, help: 'Its answer lands in its chat too, like any request.' },
    { key: 'prompt', label: 'Request', kind: FLOW_AREA_FIELD },
  ],
  [FLOW_CONDITION_BLOCK]: [
    { key: 'field', label: 'Look at', kind: FLOW_REF_FIELD },
    { key: 'operator', label: 'Check', kind: FLOW_PICK_FIELD, options: OPERATOR_OPTIONS },
    { key: 'value', label: 'Value', kind: FLOW_TEXT_FIELD, help: 'Compares text. It never calls a model.' },
  ],
  [FLOW_GUARD_BLOCK]: [
    { key: 'guard', label: 'Guard', kind: FLOW_GUARD_FIELD, help: 'The guards an admin set up in Jev.' },
    {
      key: 'text',
      label: 'Text to check',
      kind: FLOW_AREA_FIELD,
      help: 'Warns goes where it should not go out yet, like back to the agent that wrote it.',
    },
  ],
  [FLOW_APPROVAL_BLOCK]: pauseFields('What they see', 'With no answer in time, it counts as a No.'),
  [FLOW_QUESTION_BLOCK]: pauseFields('Question', 'With no answer in time, the run stops and tells you.'),
  [FLOW_WAIT_BLOCK]: [
    {
      key: 'time',
      label: WAIT_FOR_LABEL,
      kind: FLOW_PICK_FIELD,
      options: FLOW_WAIT_TIMES,
      help: `The run waits here, then goes on. Soporti checks every ${FLOW_CHECK_MINUTES} minutes, so it can go on a few minutes later.`,
    },
  ],
  [FLOW_SLACK_MESSAGE_BLOCK]: [
    { key: 'channel', label: 'Channel', kind: FLOW_TEXT_FIELD, help: 'The Soporti bot has to be in the channel.' },
    { key: 'text', label: 'Message', kind: FLOW_AREA_FIELD },
  ],
  [FLOW_ZENDESK_NOTE_BLOCK]: [{ key: 'text', label: 'Note', kind: FLOW_AREA_FIELD }],
  [FLOW_SHORTCUT_STORY_BLOCK]: [
    { key: 'how', label: WHAT_TO_DO_LABEL, kind: FLOW_PICK_FIELD, options: SHORTCUT_OPTIONS },
    { key: 'team', label: 'Team', kind: FLOW_TEAM_FIELD, shown: values => values.how !== FLOW_SHORTCUT_COMMENT },
    {
      key: 'story',
      label: 'Story',
      kind: FLOW_TEXT_FIELD,
      help: 'Its number or link, or a field like @triage.story.',
      shown: values => values.how === FLOW_SHORTCUT_COMMENT,
    },
    {
      key: 'text',
      label: 'Text',
      kind: FLOW_AREA_FIELD,
      help: 'For a new story, the first line is its title and the rest its description.',
    },
  ],
  [FLOW_GMAIL_REPLY_BLOCK]: [
    {
      key: 'how',
      label: WHAT_TO_DO_LABEL,
      kind: FLOW_PICK_FIELD,
      options: GMAIL_ACTION_OPTIONS,
      help: 'It answers the email that started the flow, from your Gmail. To send what an earlier block wrote, put an Ask for a yes on the way to it, after any agent or bot whose fields it sends.',
    },
    { key: 'text', label: 'Email', kind: FLOW_AREA_FIELD },
  ],
  [FLOW_GMAIL_LABEL_BLOCK]: [
    {
      key: 'label',
      label: 'Label',
      kind: FLOW_TEXT_FIELD,
      help: 'A label your Gmail already has, or a field like @triage.label.',
    },
    {
      key: 'remove',
      label: 'Take off',
      kind: FLOW_AREA_FIELD,
      help: 'Labels to take off the email, one per line. The one it puts is never taken off.',
    },
  ],
}

const GIVES = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: () => TICKET_FIELDS,
  [FLOW_GMAIL_EMAILS_BLOCK]: () => EMAIL_FIELDS,
  [FLOW_SCHEDULE_BLOCK]: () => [AT_DATA, SINCE_DATA],
  [FLOW_AGENT_BLOCK]: values => values.outputs ?? [],
  [FLOW_BOT_BLOCK]: () => [ANSWER_DATA],
  [FLOW_CONDITION_BLOCK]: () => [],
  [FLOW_GUARD_BLOCK]: () => [WARNINGS_DATA],
  [FLOW_APPROVAL_BLOCK]: () => [TEXT_DATA],
  [FLOW_QUESTION_BLOCK]: () => [ANSWER_DATA],
  [FLOW_WAIT_BLOCK]: () => [],
  [FLOW_SLACK_MESSAGE_BLOCK]: () => [LINK_DATA],
  [FLOW_ZENDESK_NOTE_BLOCK]: () => [LINK_DATA],
  [FLOW_SHORTCUT_STORY_BLOCK]: () => [ID_DATA, LINK_DATA],
  [FLOW_GMAIL_REPLY_BLOCK]: () => [LINK_DATA],
  [FLOW_GMAIL_LABEL_BLOCK]: () => [LINK_DATA],
}

const INITIAL_VALUES = {
  [FLOW_AGENT_BLOCK]: previousData => ({ prompt: previousData, outputs: [ANSWER_DATA] }),
  [FLOW_WAIT_BLOCK]: () => ({ time: FLOW_TIME_DAY }),
  [FLOW_SCHEDULE_BLOCK]: () => ({ timezone: BROWSER_TIMEZONE }),
}

function isEmailOrEmpty(value) {
  return value === '' || EMAIL_RE.test(value.trim())
}

function isTimeZoneOrEmpty(value) {
  if (value === '') return true

  try {
    new Intl.DateTimeFormat(undefined, { timeZone: value })
    return true
  } catch {
    return false
  }
}

function pickRepeats(values, repeats) {
  const isDayReset = DAY_REPEATS.has(repeats) && values.repeats !== repeats

  return isDayReset ? { ...values, repeats, day: FLOW_FIRST_DAY } : { ...values, repeats }
}

function pauseFields(textLabel, lateHelp) {
  return [
    {
      key: 'who',
      label: 'Who answers',
      kind: FLOW_TEXT_FIELD,
      help: WHO_HELP,
      isValid: isEmailOrEmpty,
      invalidHelp: NOT_AN_EMAIL,
    },
    { key: 'text', label: textLabel, kind: FLOW_AREA_FIELD },
    { key: 'wait', label: WAIT_FOR_LABEL, kind: FLOW_PICK_FIELD, options: WAIT_OPTIONS, help: lateHelp },
  ]
}

function mainReference(block) {
  const field = MAIN_FIELDS[block.type] ?? GIVES[block.type](block.values ?? {})[0]

  return field ? `${FLOW_REFERENCE_PREFIX}${block.ref}.${field}` : ''
}

export function sourceChoices(integrations, picked) {
  const options = integrations
    .filter(integration => integration.selectable)
    .map(integration => ({ value: `${FLOW_INTEGRATION_PREFIX}${integration.id}`, name: integration.name }))
  const allSources = options.map(option => option.value)
  const stillPickable = picked.filter(
    source => !source.startsWith(FLOW_INTEGRATION_PREFIX) || allSources.includes(source)
  )

  return { options, allSources, on: picked.length > 0 ? stillPickable : allSources }
}

export function nextOutputName(names) {
  if (names.length >= FLOW_MAX_OUTPUTS) return null

  const candidates = Array.from({ length: FLOW_MAX_OUTPUTS + 1 }, (_, at) => `${OUTPUT_NAME_BASE}${at + 1}`)

  return candidates.find(name => !names.includes(name))
}

export function toggleSource(on, { source, allSources }) {
  const next = on.includes(source) ? on.filter(other => other !== source) : [...on, source]
  const isEverySource = next.length === allSources.length && next.every(other => allSources.includes(other))

  if (next.length === 0) return null

  return isEverySource ? [] : next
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

function nextLoopIn(lines, blockId, earlier) {
  return lines.find(line => line.max && !earlier.has(line.from) && (line.to === blockId || earlier.has(line.to)))
}

export function dataFor(block, graph) {
  const earlier = reachedFrom(graph.lines, block.id)
  let loopIn = nextLoopIn(graph.lines, block.id, earlier)

  while (loopIn) {
    earlier.add(loopIn.from)
    reachedFrom(graph.lines, loopIn.from).forEach(id => earlier.add(id))
    loopIn = nextLoopIn(graph.lines, block.id, earlier)
  }

  earlier.delete(block.id)

  return graph.blocks
    .filter(other => earlier.has(other.id))
    .flatMap(other => {
      return GIVES[other.type](other.values ?? {}).map(field => `${FLOW_REFERENCE_PREFIX}${other.ref}.${field}`)
    })
}

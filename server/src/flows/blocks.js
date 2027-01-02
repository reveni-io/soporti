import { isSourceList } from '../agent/sources.js'
import {
  EMAIL_RE,
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_ASK_WAITS,
  FLOW_BOT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_DECIDE_KIND,
  FLOW_DO_KIND,
  FLOW_EACH_MESSAGE_MODE,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_GMAIL_LABEL_BLOCK,
  FLOW_GMAIL_REPLY_BLOCK,
  FLOW_GMAIL_SEND,
  FLOW_GUARD_BLOCK,
  FLOW_LONG_TEXT_MAX_LENGTH,
  FLOW_MAX_OUTPUTS,
  FLOW_NAME_RE,
  FLOW_NO_PORT,
  FLOW_OPERATOR_CONTAINS,
  FLOW_OPERATOR_IS,
  FLOW_OPERATOR_IS_NOT,
  FLOW_OUT_PORT,
  FLOW_PASS_PORT,
  FLOW_PAUSE_KIND,
  FLOW_QUESTION_BLOCK,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SHORTCUT_BUG,
  FLOW_SHORTCUT_COMMENT,
  FLOW_SHORTCUT_FEATURE,
  FLOW_SHORTCUT_STORY_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_START_KIND,
  FLOW_THINK_KIND,
  FLOW_THREAD_MODE,
  FLOW_TICKET_MODE,
  FLOW_WAIT_BLOCK,
  FLOW_WAIT_TIMES,
  FLOW_WARN_PORT,
  FLOW_WHOLE_REFERENCE_RE,
  FLOW_YES_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
  GMAIL_WRITE_DRAFT,
  MAX_SOURCES,
  SCHEDULE_DAILY,
  SCHEDULE_HOURLY,
  SCHEDULE_MONTHLY,
  SCHEDULE_MONTH_DAY_MAX,
  SCHEDULE_WEEKDAYS,
  SCHEDULE_WEEKDAY_MAX,
  SCHEDULE_WEEKLY,
} from '../constants.js'
import { capText } from '../integrations/text.js'
import { isGuardId } from '../jev/documents.js'
import { isValidTimezone } from '../schedules/next-run.js'

const FLOW_ZENDESK_TICKETS_TITLE = 'Zendesk tickets'
const FLOW_NEW_EMAILS_TITLE = 'New emails'

const NUMERIC_ID_RE = /^\d{1,20}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

const DEFAULT_DAY = 1
const MONTH_DAY_MIN = 1

const SHORT_TEXT_MAX_LENGTH = 200

const RUN_THE_FLOW_LABEL = 'Run the flow'
const WAIT_FOR_LABEL = 'Wait for'
const WHAT_TO_DO_LABEL = 'What to do'

const ZENDESK_MODES = [FLOW_TICKET_MODE, FLOW_EACH_MESSAGE_MODE]
const GMAIL_MODES = [FLOW_THREAD_MODE, FLOW_EACH_MESSAGE_MODE]

const GMAIL_ACTIONS = [GMAIL_WRITE_DRAFT, FLOW_GMAIL_SEND]
const SHORTCUT_ACTIONS = [FLOW_SHORTCUT_BUG, FLOW_SHORTCUT_FEATURE, FLOW_SHORTCUT_COMMENT]

const CONDITION_OPERATORS = [FLOW_OPERATOR_IS, FLOW_OPERATOR_IS_NOT, FLOW_OPERATOR_CONTAINS]

const REPEATS = [SCHEDULE_HOURLY, SCHEDULE_DAILY, SCHEDULE_WEEKDAYS, SCHEDULE_WEEKLY, SCHEDULE_MONTHLY]

const FLOW_BLOCKS = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: {
    kind: FLOW_START_KIND,
    isFromOutside: true,
    ports: [FLOW_OUT_PORT],
    fields: {
      view: { label: 'View', parse: parsePicked('a Zendesk view'), required: true },
      mode: { label: RUN_THE_FLOW_LABEL, parse: parseChoice(ZENDESK_MODES) },
    },
  },
  [FLOW_GMAIL_EMAILS_BLOCK]: {
    kind: FLOW_START_KIND,
    isFromOutside: true,
    ports: [FLOW_OUT_PORT],
    fields: {
      query: { label: 'Gmail search', parse: parseText(SHORT_TEXT_MAX_LENGTH), required: true },
      mode: { label: RUN_THE_FLOW_LABEL, parse: parseChoice(GMAIL_MODES) },
    },
  },
  [FLOW_SCHEDULE_BLOCK]: {
    kind: FLOW_START_KIND,
    ports: [FLOW_OUT_PORT],
    fields: {
      repeats: { label: 'Repeats', parse: parseChoice(REPEATS) },
      day: { label: 'Day', parse: parseDay, check: checkScheduleDay },
      at: { label: 'At', parse: parseTime, required: true },
      timezone: { label: 'Time zone', parse: parseTimezone, required: true },
    },
  },
  [FLOW_AGENT_BLOCK]: {
    kind: FLOW_THINK_KIND,
    ports: [FLOW_OUT_PORT],
    fields: {
      prompt: { label: 'What it has to do', parse: parseText(FLOW_LONG_TEXT_MAX_LENGTH), required: true },
      sources: { label: 'Can read', parse: parseSources },
      outputs: { label: 'Gives back', parse: parseOutputs, required: true },
    },
  },
  [FLOW_BOT_BLOCK]: {
    kind: FLOW_THINK_KIND,
    ports: [FLOW_OUT_PORT],
    fields: {
      bot: { label: 'Bot', parse: parsePicked('one of your bots'), required: true },
      prompt: { label: 'Request', parse: parseText(FLOW_LONG_TEXT_MAX_LENGTH), required: true },
    },
  },
  [FLOW_CONDITION_BLOCK]: {
    kind: FLOW_DECIDE_KIND,
    ports: [FLOW_YES_PORT, FLOW_NO_PORT],
    fields: {
      field: { label: 'Look at', parse: parseReference, required: true },
      operator: { label: 'Check', parse: parseChoice(CONDITION_OPERATORS) },
      value: {
        label: 'Value',
        parse: parseText(SHORT_TEXT_MAX_LENGTH),
        required: values => values.operator === FLOW_OPERATOR_CONTAINS,
      },
    },
  },
  [FLOW_GUARD_BLOCK]: {
    kind: FLOW_DECIDE_KIND,
    ports: [FLOW_PASS_PORT, FLOW_WARN_PORT],
    fields: {
      guard: { label: 'Guard', parse: parsePicked('a guard', isGuardId), required: true },
      text: { label: 'Text to check', parse: parseText(FLOW_LONG_TEXT_MAX_LENGTH), required: true },
    },
  },
  [FLOW_APPROVAL_BLOCK]: {
    kind: FLOW_PAUSE_KIND,
    ports: [FLOW_YES_PORT, FLOW_NO_PORT],
    fields: pauseFields('What they see'),
  },
  [FLOW_QUESTION_BLOCK]: {
    kind: FLOW_PAUSE_KIND,
    ports: [FLOW_OUT_PORT],
    fields: pauseFields('Question'),
  },
  [FLOW_WAIT_BLOCK]: {
    kind: FLOW_PAUSE_KIND,
    ports: [FLOW_OUT_PORT],
    fields: {
      time: { label: WAIT_FOR_LABEL, parse: parseChoice(Object.keys(FLOW_WAIT_TIMES)) },
    },
  },
  [FLOW_SLACK_MESSAGE_BLOCK]: {
    kind: FLOW_DO_KIND,
    ports: [FLOW_OUT_PORT],
    fields: {
      channel: { label: 'Channel', parse: parseText(SHORT_TEXT_MAX_LENGTH), required: true },
      text: { label: 'Message', parse: parseText(FLOW_LONG_TEXT_MAX_LENGTH), required: true },
    },
  },
  [FLOW_ZENDESK_NOTE_BLOCK]: {
    kind: FLOW_DO_KIND,
    ports: [FLOW_OUT_PORT],
    startsWith: { type: FLOW_ZENDESK_TICKETS_BLOCK, name: FLOW_ZENDESK_TICKETS_TITLE },
    fields: {
      text: { label: 'Note', parse: parseText(FLOW_LONG_TEXT_MAX_LENGTH), required: true },
    },
  },
  [FLOW_SHORTCUT_STORY_BLOCK]: {
    kind: FLOW_DO_KIND,
    ports: [FLOW_OUT_PORT],
    fields: {
      how: { label: WHAT_TO_DO_LABEL, parse: parseChoice(SHORTCUT_ACTIONS) },
      team: {
        label: 'Team',
        parse: parsePicked('a Shortcut team', isUuid),
        required: values => values.how !== FLOW_SHORTCUT_COMMENT,
      },
      story: {
        label: 'Story',
        parse: parseText(SHORT_TEXT_MAX_LENGTH),
        required: values => values.how === FLOW_SHORTCUT_COMMENT,
      },
      text: { label: 'Text', parse: parseText(FLOW_LONG_TEXT_MAX_LENGTH), required: true },
    },
  },
  [FLOW_GMAIL_REPLY_BLOCK]: {
    kind: FLOW_DO_KIND,
    ports: [FLOW_OUT_PORT],
    startsWith: { type: FLOW_GMAIL_EMAILS_BLOCK, name: FLOW_NEW_EMAILS_TITLE },
    fields: {
      how: { label: WHAT_TO_DO_LABEL, parse: parseChoice(GMAIL_ACTIONS) },
      text: { label: 'Email', parse: parseText(FLOW_LONG_TEXT_MAX_LENGTH), required: true },
    },
  },
  [FLOW_GMAIL_LABEL_BLOCK]: {
    kind: FLOW_DO_KIND,
    ports: [FLOW_OUT_PORT],
    startsWith: { type: FLOW_GMAIL_EMAILS_BLOCK, name: FLOW_NEW_EMAILS_TITLE },
    fields: {
      label: { label: 'Label', parse: parseText(SHORT_TEXT_MAX_LENGTH), required: true },
      remove: { label: 'Take off', parse: parseText(FLOW_LONG_TEXT_MAX_LENGTH) },
    },
  },
}

function parseText(maxLength) {
  return value => {
    if (value === undefined || value === null) return { value: '' }
    if (typeof value !== 'string') return { error: 'must be text' }
    if (value.length > maxLength) return { error: `is too long (max ${maxLength} characters)` }

    return { value }
  }
}

function parseChoice(options) {
  return value => {
    if (value === undefined || value === null) return { value: options[0] }
    if (!options.includes(value)) return { error: `must be one of: ${options.join(', ')}` }

    return { value }
  }
}

function parseReference(value) {
  if (value === undefined || value === null || value === '') return { value: '' }
  if (typeof value !== 'string' || !FLOW_WHOLE_REFERENCE_RE.test(value)) return { error: 'must look like @block.field' }

  return { value }
}

function parseSources(value) {
  if (value === undefined || value === null) return { value: [] }
  if (!isSourceList(value)) return { error: `must be a list of up to ${MAX_SOURCES} sources` }

  return { value }
}

function parseOutputs(value) {
  if (value === undefined || value === null) return { value: [] }
  if (!Array.isArray(value) || value.length > FLOW_MAX_OUTPUTS) {
    return { error: `must be a list of up to ${FLOW_MAX_OUTPUTS} names` }
  }
  if (!value.every(name => typeof name === 'string' && FLOW_NAME_RE.test(name))) {
    return { error: 'must use lowercase letters, digits and underscores, starting with a letter' }
  }
  if (new Set(value).size !== value.length) return { error: 'cannot repeat a name' }

  return { value }
}

function parseWho(value) {
  if (value === undefined || value === null || value === '') return { value: '' }
  if (typeof value !== 'string' || !EMAIL_RE.test(value.trim())) return { error: 'must be an email address' }

  return { value: value.trim().toLowerCase() }
}

function pauseFields(textLabel) {
  return {
    who: { label: 'Who answers', parse: parseWho },
    text: { label: textLabel, parse: parseText(FLOW_LONG_TEXT_MAX_LENGTH), required: true },
    wait: { label: WAIT_FOR_LABEL, parse: parseChoice(Object.keys(FLOW_ASK_WAITS)) },
  }
}

function isNumericId(id) {
  return NUMERIC_ID_RE.test(id)
}

function isUuid(id) {
  return UUID_RE.test(id)
}

function parsePicked(what, isId = isNumericId) {
  return value => {
    if (value === undefined || value === null) return { value: null }

    const id = String(value.id ?? '')

    if (!isId(id)) return { error: `needs the id of ${what}` }

    const title = typeof value.title === 'string' ? capText(value.title.trim(), SHORT_TEXT_MAX_LENGTH) : ''

    return { value: { id, title } }
  }
}

function parseTime(value) {
  if (value === undefined || value === null || value === '') return { value: '' }
  if (typeof value !== 'string' || !TIME_RE.test(value)) return { error: 'must be a time like 09:00' }

  return { value }
}

function parseDay(value) {
  if (value === undefined || value === null) return { value: DEFAULT_DAY }
  if (!Number.isInteger(value) || value < 0 || value > SCHEDULE_MONTH_DAY_MAX) {
    return { error: `must be a number from 0 to ${SCHEDULE_MONTH_DAY_MAX}` }
  }

  return { value }
}

function parseTimezone(value) {
  if (value === undefined || value === null || value === '') return { value: '' }
  if (!isValidTimezone(value)) return { error: 'must be a time zone like Europe/Madrid' }

  return { value }
}

function checkScheduleDay({ repeats, day }) {
  if (repeats === SCHEDULE_WEEKLY && day > SCHEDULE_WEEKDAY_MAX) {
    return `must be a day of the week, from 0 (Sunday) to ${SCHEDULE_WEEKDAY_MAX}`
  }
  if (repeats === SCHEDULE_MONTHLY && day < MONTH_DAY_MIN) {
    return `must be a day of the month, from ${MONTH_DAY_MIN} to ${SCHEDULE_MONTH_DAY_MAX}`
  }

  return null
}

function isEmpty(value) {
  if (typeof value === 'string') return value.trim() === ''

  return value === null || (Array.isArray(value) && value.length === 0)
}

function isRequired(field, values) {
  return typeof field.required === 'function' ? field.required(values) : Boolean(field.required)
}

export function findBlock(type) {
  return Object.hasOwn(FLOW_BLOCKS, type) ? FLOW_BLOCKS[type] : null
}

export function parseBlockValues(block, values) {
  const definition = findBlock(block.type)
  const parsed = {}

  for (const [key, field] of Object.entries(definition.fields)) {
    const result = field.parse(values?.[key])

    if (result.error) return { error: `"${field.label}" in "${block.title}" ${result.error}.` }

    parsed[key] = result.value
  }

  for (const field of Object.values(definition.fields)) {
    const problem = field.check?.(parsed)

    if (problem) return { error: `"${field.label}" in "${block.title}" ${problem}.` }
  }

  return { value: parsed }
}

export function findMissingValue(block) {
  const definition = findBlock(block.type)
  const missing = Object.entries(definition.fields).find(([key, field]) => {
    return isRequired(field, block.values) && isEmpty(block.values[key])
  })

  if (!missing) return null

  return `Fill in "${missing[1].label}" in "${block.title}".`
}

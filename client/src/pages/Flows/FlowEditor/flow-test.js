import {
  FLOW_GMAIL_LABEL_BLOCK,
  FLOW_GMAIL_REPLY_BLOCK,
  FLOW_RUN_DONE,
  FLOW_RUN_RUNNING,
  FLOW_RUN_WAITING,
  FLOW_SHORTCUT_STORY_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_WAIT_BLOCK,
  FLOW_WAIT_TIMES,
  FLOW_ZENDESK_NOTE_BLOCK,
} from '../../../constants.js'
import { formatValues, markRun, runStatus } from '../run-summary.js'

const FLOW_LIVE_RUN_STATUSES = new Set([FLOW_RUN_RUNNING, FLOW_RUN_WAITING])
const SENDER_TYPES = new Set([
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_GMAIL_REPLY_BLOCK,
  FLOW_GMAIL_LABEL_BLOCK,
  FLOW_SHORTCUT_STORY_BLOCK,
])

const IDLE = 'A test uses sample data and sends nothing.'
const REACHED_END = 'The test reached the end. Pick a block to see what it gave.'
const TESTING = 'Testing…'
const FAILED = 'Failed:'
const NOT_SENT = 'Not sent, this is a test.'
const NO_WAIT = 'A test doesn’t wait. For real:'
const ANSWER_TO_GO_ON = 'Answer on the right to go on.'

export function isTestLive(test) {
  return Boolean(test?.run) && FLOW_LIVE_RUN_STATUSES.has(test.run.status)
}

export function markTest(test) {
  if (!test) return null

  return markRun({ ...test.run, waitingAt: test.ask ? [test.ask.blockId] : [] })
}

export function lastStepOf(test, blockId) {
  return test?.run.steps?.findLast(step => step.blockId === blockId) ?? null
}

function waitTimeName(value) {
  return FLOW_WAIT_TIMES.find(time => time.value === value)?.name.toLowerCase()
}

export function describeTestStep(step, block) {
  if (step.error) return `${FAILED} ${step.error}`
  if (SENDER_TYPES.has(block.type)) return `${NOT_SENT}\n\n${step.values.text}`
  if (block.type === FLOW_WAIT_BLOCK) return `${NO_WAIT} ${waitTimeName(block.values.time)}.`

  return formatValues(step.values)
}

export function describeTest(test) {
  if (!test) return IDLE
  if (test.ask) return `Waiting at “${test.ask.title}”. ${ANSWER_TO_GO_ON}`
  if (isTestLive(test)) return TESTING
  if (test.run.status === FLOW_RUN_DONE) return REACHED_END

  return runStatus(test.run).label
}

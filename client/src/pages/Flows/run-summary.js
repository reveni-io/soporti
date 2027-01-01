import {
  FLOW_AGAIN_PORT,
  FLOW_AGENT_BLOCK,
  FLOW_CHECK_MINUTES,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_NO_PORT,
  FLOW_PASS_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_LABELS,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_SPENT_PORT,
  FLOW_WARN_PORT,
  FLOW_YES_PORT,
  FLOW_ZENDESK_TICKETS_BLOCK,
  MS_PER_DAY,
  MS_PER_HOUR,
  MS_PER_MINUTE,
  MS_PER_SECOND,
} from '../../constants.js'
import { formatWhen, startTypeOf } from './block-catalog.js'
import { portKey } from './flow-graph.js'

const ISO_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/

const LOOKS_FOR = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: `On, looks for new tickets every ${FLOW_CHECK_MINUTES} minutes`,
  [FLOW_GMAIL_EMAILS_BLOCK]: `On, looks for new emails every ${FLOW_CHECK_MINUTES} minutes`,
}

const RUNS_ON_SCHEDULE = 'On, runs on its schedule'
const RUNS_BY_HAND = 'Off, it runs only when you run it'

const STATUS_TONES = {
  [FLOW_RUN_RUNNING]: 'live',
  [FLOW_RUN_WAITING]: 'live',
  [FLOW_RUN_DONE]: 'good',
  [FLOW_RUN_STOPPED]: 'bad',
  [FLOW_RUN_FAILED]: 'bad',
}

const WRAPPED_UP = 'Ran out of turns, so it answered with what it had'
const WENT_OTHER_WAY = ' This run went the other way.'

const NO_VALUES = 'Nothing'

const UNDER_A_SECOND = 'under 1 s'
const SPAN_UNITS = [
  { below: MS_PER_MINUTE, size: MS_PER_SECOND, label: 's' },
  { below: MS_PER_HOUR, size: MS_PER_MINUTE, label: 'min' },
  { below: MS_PER_DAY, size: MS_PER_HOUR, label: 'h' },
  { below: Infinity, size: MS_PER_DAY, label: 'd' },
]

const ENDED = new Set([FLOW_RUN_DONE, FLOW_RUN_STOPPED, FLOW_RUN_FAILED])

const PORT_NAMES = {
  [FLOW_YES_PORT]: 'Went to Yes',
  [FLOW_NO_PORT]: 'Went to No',
  [FLOW_SPENT_PORT]: 'Went out after its tries',
  [FLOW_AGAIN_PORT]: 'Sent back to the agent',
  [FLOW_PASS_PORT]: 'The guard passed it',
  [FLOW_WARN_PORT]: 'The guard warned',
}

export function runTitle(run) {
  if (run.trigger.subject) return run.trigger.subject
  if (run.trigger.at) return `Scheduled for ${formatWhen(run.trigger.at)}`

  return `Run ${run.id}`
}

export function runStatus(run) {
  const status = FLOW_RUN_LABELS[run.status]
  const label = run.error ? `${status}: ${run.error}` : status

  return { label, tone: STATUS_TONES[run.status] }
}

function showValue(value) {
  if (typeof value !== 'string') return JSON.stringify(value)
  if (ISO_TIME_RE.test(value)) return formatWhen(value)

  return value
}

export function findAgentOfStep(step, blocks) {
  const block = blocks.find(other => other.id === step.blockId)

  return block?.type === FLOW_AGENT_BLOCK ? block : null
}

export function formatValues(values) {
  const lines = Object.entries(values ?? {}).map(([key, value]) => `${key}: ${showValue(value)}`)

  return lines.length > 0 ? lines.join('\n') : NO_VALUES
}

export function describeStep(step, blocks) {
  const block = blocks.find(other => other.id === step.blockId)
  const first = Object.values(step.values ?? {})[0]

  return {
    title: block?.title ?? `A block that is no longer in the flow (${step.blockId})`,
    told: PORT_NAMES[step.port] ?? (first === undefined ? '' : showValue(first)),
  }
}

function formatSpan(ms) {
  if (ms < MS_PER_SECOND) return UNDER_A_SECOND

  const unit = SPAN_UNITS.find(({ below, size }) => Math.round(ms / size) * size < below)

  return `${Math.round(ms / unit.size)} ${unit.label}`
}

export function describeTime(step) {
  if (typeof step.waited === 'number') return `Waited ${formatSpan(step.waited)}`
  if (typeof step.took === 'number') return `Took ${formatSpan(step.took)}`

  return ''
}

export function describeWrapUp(step) {
  return step.wrappedUp ? WRAPPED_UP : ''
}

export function describeRunning(flow) {
  if (!flow.enabled) return RUNS_BY_HAND

  return LOOKS_FOR[startTypeOf(flow.graph)] ?? RUNS_ON_SCHEDULE
}

export function markRun(run) {
  const steps = run.steps ?? []
  const reached = Object.fromEntries(steps.map(step => [step.blockId, step.error ? FLOW_RUN_FAILED : FLOW_RUN_DONE]))
  const stopped = Object.fromEntries(steps.filter(step => step.stopped).map(step => [step.blockId, FLOW_RUN_STOPPED]))
  const waiting = Object.fromEntries((run.waitingAt ?? []).map(blockId => [blockId, FLOW_RUN_WAITING]))
  const ports = new Set(steps.filter(step => step.port).map(step => portKey(step.blockId, step.port)))

  return { blocks: { ...reached, ...stopped, ...waiting }, ports }
}

export function describeNotReached(run, blocks) {
  const reached = new Set((run.steps ?? []).map(step => step.blockId))
  const missed = blocks.filter(block => !reached.has(block.id)).map(block => `“${block.title}”`)

  if (!ENDED.has(run.status) || missed.length === 0) return ''

  return `Not reached: ${missed.join(', ')}.${run.status === FLOW_RUN_DONE ? WENT_OTHER_WAY : ''}`
}

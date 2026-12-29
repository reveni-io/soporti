import { formatWhen, startTypeOf } from '../block-catalog.js'

const LOOKS_FOR = {
  zendesk_tickets: 'On, looks for new tickets every 5 minutes',
  gmail_emails: 'On, looks for new emails every 5 minutes',
}
const STATUSES = {
  running: { label: 'Running', tone: 'live' },
  waiting: { label: 'Waiting', tone: 'live' },
  done: { label: 'Done', tone: 'good' },
  stopped: { label: 'Stopped', tone: 'bad' },
  failed: { label: 'Failed', tone: 'bad' },
}
const SECOND_MS = 1000
const MINUTE_MS = 60_000
const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
const STOPPED = 'stopped'
const ENDED = new Set(['done', STOPPED, 'failed'])
const PORT_NAMES = {
  yes: 'Went to Yes',
  no: 'Went to No',
  spent: 'Went out after its tries',
  again: 'Sent back to the agent',
  pass: 'The guard passed it',
  warn: 'The guard warned',
}

export function runTitle(run) {
  if (run.trigger.subject) return run.trigger.subject
  if (run.trigger.at) return `Scheduled for ${formatWhen(run.trigger.at)}`

  return `Run ${run.id}`
}

export function runStatus(run) {
  const status = STATUSES[run.status]
  const label = run.error ? `${status.label}: ${run.error}` : status.label

  return { label, tone: status.tone }
}

function showValue(value) {
  return typeof value === 'string' ? value : JSON.stringify(value)
}

export function formatValues(values) {
  const lines = Object.entries(values ?? {}).map(([key, value]) => `${key}: ${showValue(value)}`)

  return lines.length > 0 ? lines.join('\n') : 'Nothing'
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
  if (ms < SECOND_MS) return 'under 1 s'
  if (ms < MINUTE_MS) return `${Math.round(ms / SECOND_MS)} s`
  if (ms < HOUR_MS) return `${Math.round(ms / MINUTE_MS)} min`
  if (ms < DAY_MS) return `${Math.round(ms / HOUR_MS)} h`

  return `${Math.round(ms / DAY_MS)} d`
}

export function describeTime(step) {
  if (typeof step.waited === 'number') return `Waited ${formatSpan(step.waited)}`
  if (typeof step.took === 'number') return `Took ${formatSpan(step.took)}`

  return ''
}

export function describeRunning(flow) {
  if (!flow.enabled) return 'Off, it runs only when you run it'

  return LOOKS_FOR[startTypeOf(flow.graph)] ?? 'On, runs on its schedule'
}

export function markRun(run) {
  const steps = run.steps ?? []
  const last = steps.at(-1)
  const reached = Object.fromEntries(steps.map(step => [step.blockId, step.error ? 'failed' : 'done']))
  const stopped = run.status === STOPPED && last ? { [last.blockId]: STOPPED } : {}
  const waiting = Object.fromEntries((run.waitingAt ?? []).map(blockId => [blockId, 'waiting']))
  const ports = new Set(steps.filter(step => step.port).map(step => `${step.blockId}:${step.port}`))

  return { blocks: { ...reached, ...stopped, ...waiting }, ports }
}

export function describeNotReached(run, blocks) {
  const reached = new Set((run.steps ?? []).map(step => step.blockId))
  const missed = blocks.filter(block => !reached.has(block.id)).map(block => `“${block.title}”`)

  if (!ENDED.has(run.status) || missed.length === 0) return ''

  return `Not reached: ${missed.join(', ')}.${run.status === 'done' ? ' This run went the other way.' : ''}`
}

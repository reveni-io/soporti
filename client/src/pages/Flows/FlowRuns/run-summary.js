const STATUSES = {
  running: { label: 'Running', tone: 'live' },
  waiting: { label: 'Waiting for an answer', tone: 'live' },
  done: { label: 'Done', tone: 'good' },
  stopped: { label: 'Stopped', tone: 'bad' },
  failed: { label: 'Failed', tone: 'bad' },
}
const PORT_NAMES = { yes: 'Went to Yes', no: 'Went to No', spent: 'Went out after its tries' }
const TIME_FORMAT = { dateStyle: 'medium', timeStyle: 'short' }

export function formatWhen(iso) {
  return new Date(iso).toLocaleString([], TIME_FORMAT)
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

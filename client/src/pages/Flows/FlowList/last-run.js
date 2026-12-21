import { flowAskPath, flowRunsPath, formatWhen } from '../block-catalog.js'

const ASK_LABELS = { approval: 'Waiting for your yes', question: 'Waiting for your answer' }
const LIVE_LABELS = { running: 'Running now', waiting: 'Waiting for someone', done: 'See what it did' }

function outcomeLabel(flow) {
  const run = flow.lastRun
  const verb = run.status === 'failed' ? 'Failed' : 'Stopped'
  const title = flow.graph.blocks.find(block => block.id === run.blockId)?.title

  if (LIVE_LABELS[run.status]) return LIVE_LABELS[run.status]

  return title ? `${verb} at “${title}”` : verb
}

export function describeLastRun(flow) {
  const run = flow.lastRun

  if (!run) return null
  if (run.askId) return { when: formatWhen(run.startedAt), label: ASK_LABELS[run.askKind], to: flowAskPath(run.askId) }

  return { when: formatWhen(run.startedAt), label: outcomeLabel(flow), to: flowRunsPath(flow.id) }
}

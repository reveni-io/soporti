import {
  FLOW_ASK_APPROVAL,
  FLOW_ASK_QUESTION,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_RUN_WAITING,
} from '../../../constants.js'
import { flowAskPath, flowRunsPath, formatWhen } from '../block-catalog.js'

const FAILED_LABEL = 'Failed'
const STOPPED_LABEL = 'Stopped'
const ASK_LABELS = { [FLOW_ASK_APPROVAL]: 'Waiting for your yes', [FLOW_ASK_QUESTION]: 'Waiting for your answer' }
const LIVE_LABELS = {
  [FLOW_RUN_RUNNING]: 'Running now',
  [FLOW_RUN_WAITING]: 'Waiting',
  [FLOW_RUN_DONE]: 'See what it did',
}

function outcomeLabel(flow) {
  const run = flow.lastRun
  const verb = run.status === FLOW_RUN_FAILED ? FAILED_LABEL : STOPPED_LABEL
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

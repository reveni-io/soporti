import { FLOW_RUN_FAILED } from '../constants.js'
import { wholeReferenceOf } from './graph.js'

const APPROVAL_TYPE = 'approval'

function applyStep(outputs, { step, blocks }) {
  const block = blocks.find(candidate => candidate.id === step.blockId)

  if (!block || step.error) return outputs

  const given = { ...outputs, [block.ref]: step.values }
  const edited = block.type === APPROVAL_TYPE ? wholeReferenceOf(block) : null

  if (!edited || !given[edited.ref]) return given

  return { ...given, [edited.ref]: { ...given[edited.ref], [edited.field]: step.values.text } }
}

export function findGoOnStart(graph, run) {
  const steps = run.steps ?? []
  const failed = steps.at(-1)

  if (run.status !== FLOW_RUN_FAILED || !failed?.error) return null
  if (!graph.blocks.some(block => block.id === failed.blockId)) return null

  const earlier = steps.slice(0, -1)
  const outputs = earlier.reduce((given, step) => applyStep(given, { step, blocks: graph.blocks }), {})

  return { blockId: failed.blockId, steps: earlier, outputs }
}

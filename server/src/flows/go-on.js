import { FLOW_AGAIN_PORT, FLOW_APPROVAL_BLOCK, FLOW_NOTES_KEY, FLOW_RUN_FAILED } from '../constants.js'
import { findDraftingAgent, wholeReferenceOf } from './graph.js'

function withNote(outputs, { step, block, blocks }) {
  const note = step.port === FLOW_AGAIN_PORT ? step.values?.note : null
  const agent = note ? findDraftingAgent({ blocks }, block.id) : null

  if (!agent) return outputs

  return { ...outputs, [FLOW_NOTES_KEY]: { ...outputs[FLOW_NOTES_KEY], [agent.ref]: note } }
}

function applyStep(outputs, { step, blocks }) {
  const block = blocks.find(candidate => candidate.id === step.blockId)

  if (!block || step.error) return outputs

  const given = withNote({ ...outputs, [block.ref]: step.values }, { step, block, blocks })
  const edited = block.type === FLOW_APPROVAL_BLOCK ? wholeReferenceOf(block) : null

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

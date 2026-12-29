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
  const failed = run.status === FLOW_RUN_FAILED ? steps.findLast(step => step.error) : null
  const exists = blockId => graph.blocks.some(block => block.id === blockId)

  if (!failed || !exists(failed.blockId)) return null

  const earlier = steps.filter(step => step !== failed)
  const outputs = earlier.reduce((given, step) => applyStep(given, { step, blocks: graph.blocks }), {})
  const blockIds = [failed.blockId, ...(failed.pending ?? []).filter(exists)]

  return { blockIds, steps: earlier, outputs }
}

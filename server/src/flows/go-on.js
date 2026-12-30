import { FLOW_AGAIN_PORT, FLOW_APPROVAL_BLOCK, FLOW_NOTES_KEY, FLOW_RUN_FAILED } from '../constants.js'
import { findDraftingAgent, findEditableField } from './graph.js'

function withNote(outputs, { step, block, graph }) {
  const notes = outputs[FLOW_NOTES_KEY] ?? {}
  const note = step.port === FLOW_AGAIN_PORT ? step.values?.note : null
  const agent = block.type === FLOW_APPROVAL_BLOCK ? findDraftingAgent(graph, block.id) : null

  if (!agent || (!note && !notes[agent.ref])) return outputs

  const { [agent.ref]: _answered, ...otherNotes } = notes

  return { ...outputs, [FLOW_NOTES_KEY]: note ? { ...otherNotes, [agent.ref]: note } : otherNotes }
}

function applyStep(outputs, { step, graph }) {
  const block = graph.blocks.find(candidate => candidate.id === step.blockId)

  if (!block || step.error) return outputs

  const given = withNote({ ...outputs, [block.ref]: step.values }, { step, block, graph })
  const edited = block.type === FLOW_APPROVAL_BLOCK ? findEditableField(graph, block) : null

  if (!edited || !given[edited.ref]) return given

  return { ...given, [edited.ref]: { ...given[edited.ref], [edited.field]: step.values.text } }
}

export function findGoOnStart(graph, run) {
  const steps = run.steps ?? []
  const failed = run.status === FLOW_RUN_FAILED ? steps.findLast(step => step.error) : null
  const exists = blockId => graph.blocks.some(block => block.id === blockId)

  if (!failed || !exists(failed.blockId)) return null

  const earlier = steps.filter(step => step !== failed)
  const outputs = earlier.reduce((given, step) => applyStep(given, { step, graph }), {})
  const blockIds = [failed.blockId, ...(failed.pending ?? []).filter(exists)]

  return { blockIds, steps: earlier, outputs }
}

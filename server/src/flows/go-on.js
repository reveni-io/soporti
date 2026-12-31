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

function findEditedField(block, { graph, ranGraph }) {
  if (block.type !== FLOW_APPROVAL_BLOCK) return null

  const shown = ranGraph.blocks.find(candidate => candidate.id === block.id) ?? block
  const edited = findEditableField(ranGraph, shown)
  const writer = edited && ranGraph.blocks.find(candidate => candidate.ref === edited.ref)
  const current = writer && graph.blocks.find(candidate => candidate.id === writer.id && candidate.type === writer.type)

  return current ? { ...edited, ref: current.ref } : edited
}

function applyStep(outputs, { step, graph, ranGraph }) {
  const ownGraph = isStillThere(step.blockId, { graph, ranGraph }) ? graph : ranGraph
  const block = ownGraph.blocks.find(candidate => candidate.id === step.blockId)

  if (!block) return outputs

  const given = withNote({ ...outputs, [block.ref]: step.values }, { step, block, graph: ownGraph })
  const edited = findEditedField(block, { graph, ranGraph })

  if (!edited || !given[edited.ref]) return given

  return { ...given, [edited.ref]: { ...given[edited.ref], [edited.field]: step.values.text } }
}

function isStillThere(blockId, { graph, ranGraph }) {
  const block = graph.blocks.find(candidate => candidate.id === blockId)
  const ran = ranGraph.blocks.find(candidate => candidate.id === blockId)

  return Boolean(block && ran && block.type === ran.type)
}

export function findGoOnStart(graph, run) {
  const steps = run.steps ?? []
  const failures = run.status === FLOW_RUN_FAILED ? steps.filter(step => step.error) : []
  const ranGraph = run.graph ?? graph
  const exists = blockId => isStillThere(blockId, { graph, ranGraph })

  const failedIds = failures.map(step => step.blockId).filter(exists)

  if (failedIds.length === 0) return null

  const earlier = steps.filter(step => !step.error)
  const outputs = earlier.reduce((given, step) => applyStep(given, { step, graph, ranGraph }), {})
  const pending = failures.flatMap(step => step.pending ?? []).filter(exists)
  const blockIds = [...new Set([...failedIds, ...pending])]

  return { blockIds, steps: earlier, outputs }
}

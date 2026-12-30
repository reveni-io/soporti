import { dataFor, describeData } from '../../../block-fields.js'
import { linesOutOf } from '../../../flow-graph.js'

const NO_BLOCK = { data: [], about: {}, lines: null }

export function useBlockInspectorView(block, graph) {
  if (!block) return NO_BLOCK

  const data = dataFor(block, graph)
  const about = Object.fromEntries(data.map(reference => [reference, describeData(reference, graph.blocks)]))

  return { data, about, lines: linesOutOf(block, graph) }
}

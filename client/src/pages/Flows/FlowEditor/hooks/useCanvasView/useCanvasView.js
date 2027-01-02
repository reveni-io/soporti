import { FLOW_MAX_BLOCKS, FLOW_MAX_LINES } from '../../../../../constants.js'
import { isStartBlock } from '../../../block-catalog.js'
import { markGraph, nextTargets } from '../../../flow-graph.js'

export function useCanvasView({ nodes, edges, marks, palette }) {
  const lines = edges.map(edge => edge.data.line)
  const shown = markGraph(nodes, edges, marks)

  return {
    lines,
    shownNodes: shown.nodes,
    shownEdges: shown.edges,
    hasStart: nodes.some(node => isStartBlock(node.data.block)),
    isBlockFull: nodes.length >= FLOW_MAX_BLOCKS,
    isLineFull: lines.length >= FLOW_MAX_LINES,
    targets: nextTargets(nodes, lines, palette),
  }
}

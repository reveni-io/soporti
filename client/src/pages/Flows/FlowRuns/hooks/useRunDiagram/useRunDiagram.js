import { drawRun } from '../../../flow-graph.js'

export function useRunDiagram({ graph, marks }) {
  const { nodes, edges } = drawRun(graph, marks)

  return { nodes, edges }
}

import { useRef, useState } from 'react'
import { toEdge, toGraph, toNode } from '../../flow-graph.js'

const MAX_STEPS = 40

export function useGraphHistory({ nodes, edges, setNodes, setEdges }) {
  const [snapshots, setSnapshots] = useState([])
  const lastKey = useRef(null)

  function remember(key = null) {
    if (key && key === lastKey.current) return

    const graph = toGraph(nodes, edges)

    lastKey.current = key
    setSnapshots(current => [...current, graph].slice(-MAX_STEPS))
  }

  function undo() {
    const previous = snapshots.at(-1)

    if (!previous) return

    lastKey.current = null
    setSnapshots(current => current.slice(0, -1))
    setNodes(previous.blocks.map(toNode))
    setEdges(previous.lines.map(toEdge))
  }

  return { remember, undo, canUndo: snapshots.length > 0 }
}

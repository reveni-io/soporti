import { useRef, useState } from 'react'
import { toEdge, toGraph, toNode } from '../../../flow-graph.js'

const MAX_STEPS = 40

export function useGraphHistory({ nodes, edges, setNodes, setEdges }) {
  const [snapshots, setSnapshots] = useState([])
  const lastKey = useRef(null)
  const lastDrawing = useRef(null)

  function remember(key = null) {
    const isSameDrawing = lastDrawing.current?.nodes === nodes && lastDrawing.current?.edges === edges

    if (isSameDrawing || (key && key === lastKey.current)) return

    const graph = toGraph(nodes, edges)

    lastKey.current = key
    lastDrawing.current = { nodes, edges }
    setSnapshots(current => [...current, graph].slice(-MAX_STEPS))
  }

  function endGesture() {
    lastKey.current = null
  }

  function handleUndo() {
    const previous = snapshots.at(-1)

    if (!previous) return

    lastKey.current = null
    lastDrawing.current = null
    setSnapshots(current => current.slice(0, -1))
    setNodes(previous.blocks.map(toNode))
    setEdges(previous.lines.map(toEdge))
  }

  return { remember, endGesture, handleUndo, canUndo: snapshots.length > 0 }
}

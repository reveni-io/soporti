import { useRef, useState } from 'react'
import { applyEdgeChanges, useEdgesState, useNodesState } from '@xyflow/react'
import {
  connectLine,
  createBlock,
  dropLooseLines,
  portsOf,
  toEdge,
  toGraph,
  toNode,
  withTries,
} from '../../../flow-graph.js'
import { startTypeOf } from '../../../block-catalog.js'
import { useGraphHistory } from '../useGraphHistory/useGraphHistory.js'
import { FLOW_CHANGE_KEY_PREFIX } from '../../../../../constants.js'

const MOVE_KEY_PREFIX = 'move:'

function livePalette(palette, graph) {
  if (!palette?.from) return palette

  const block = graph.blocks.find(other => other.id === palette.from)
  const hasPort =
    block && portsOf(block, { lines: graph.lines, isSelected: true }).some(port => port.id === palette.port)

  return hasPort ? palette : null
}

export function useFlowDrawing(initialGraph) {
  const [openedPalette, setPalette] = useState(null)
  const [nodes, setNodes, onNodesChange] = useNodesState(initialGraph.blocks.map(toNode))
  const [edges, setEdges] = useEdgesState(initialGraph.lines.map(toEdge))
  const usedIdsRef = useRef(new Set(initialGraph.blocks.map(block => block.id)))
  const graph = toGraph(nodes, edges)
  const palette = livePalette(openedPalette, graph)
  const selected = nodes.find(node => node.selected)?.data.block ?? null
  const history = useGraphHistory({ nodes, edges, setNodes, setEdges })

  function closePaletteOf(ids) {
    setPalette(current => (ids.includes(current?.from) ? null : current))
  }

  function addLine(connection) {
    setEdges(current => dropLooseLines([...current, toEdge(connectLine(graph.lines, connection))]))
  }

  function handleAdd(type) {
    history.remember()

    const from = palette?.from ? palette : null
    const block = createBlock(type, graph, from, usedIdsRef.current)

    usedIdsRef.current.add(block.id)
    setNodes(current => [...current.map(node => ({ ...node, selected: false })), { ...toNode(block), selected: true }])
    if (from) addLine({ source: from.from, sourceHandle: from.port, target: block.id })
    setPalette(null)
  }

  function handlePick(target) {
    history.remember()
    addLine({ source: palette.from, sourceHandle: palette.port, target })
    setPalette(null)
  }

  function handleBlockChange(block) {
    history.remember(`${FLOW_CHANGE_KEY_PREFIX}${block.id}`)
    setNodes(current => current.map(node => (node.id === block.id ? { ...node, data: { ...node.data, block } } : node)))
  }

  function handleBlockRemove(id) {
    history.remember()
    setNodes(current => current.filter(node => node.id !== id))
    setEdges(current => dropLooseLines(current.filter(edge => edge.source !== id && edge.target !== id)))
    closePaletteOf([id])
  }

  function handleLineRemove(line) {
    history.remember()
    setEdges(current => dropLooseLines(current.filter(edge => edge.data.line !== line)))
  }

  function handleTriesChange(blockId, max) {
    const isChanging = edges.some(edge => edge.source === blockId && edge.data.line.max && edge.data.line.max !== max)

    if (!isChanging) return

    history.remember()
    setEdges(current => withTries(current, blockId, max))
  }

  function handleConnect(connection) {
    history.remember()
    addLine(connection)
  }

  function handleNodesChange(changes) {
    const moved = changes.find(change => change.type === 'position')
    const isDropped = changes.some(change => change.type === 'position' && change.dragging === false)
    const removed = changes.filter(change => change.type === 'remove').map(change => change.id)

    if (changes.some(change => change.type === 'select')) history.endGesture()
    if (moved) history.remember(`${MOVE_KEY_PREFIX}${moved.id}`)
    if (removed.length > 0) history.remember()

    onNodesChange(changes)
    closePaletteOf(removed)

    if (isDropped) history.endGesture()
  }

  function handleEdgesChange(changes) {
    if (changes.some(change => change.type === 'remove')) history.remember()

    setEdges(current => dropLooseLines(applyEdgeChanges(changes, current)))
  }

  return {
    nodes,
    edges,
    graph,
    startType: startTypeOf(graph),
    selected,
    palette,
    setPalette,
    canUndo: history.canUndo,
    handleUndo: history.handleUndo,
    handleAdd,
    handlePick,
    handleBlockChange,
    handleBlockRemove,
    handleLineRemove,
    handleTriesChange,
    handleConnect,
    handleNodesChange,
    handleEdgesChange,
  }
}

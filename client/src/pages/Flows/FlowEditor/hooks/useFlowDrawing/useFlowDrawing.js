import { useState } from 'react'
import { applyEdgeChanges, useEdgesState, useNodesState } from '@xyflow/react'
import { connectLine, createBlock, dropLooseLines, toEdge, toGraph, toNode, withTries } from '../../../flow-graph.js'
import { startTypeOf } from '../../../block-catalog.js'
import { useGraphHistory } from '../useGraphHistory/useGraphHistory.js'

export function useFlowDrawing(initialGraph) {
  const [palette, setPalette] = useState(null)
  const [nodes, setNodes, onNodesChange] = useNodesState(initialGraph.blocks.map(toNode))
  const [edges, setEdges] = useEdgesState(initialGraph.lines.map(toEdge))
  const graph = toGraph(nodes, edges)
  const selected = nodes.find(node => node.selected)?.data.block ?? null
  const history = useGraphHistory({ nodes, edges, setNodes, setEdges })

  function addLine(connection) {
    setEdges(current => [...current, toEdge(connectLine(graph.lines, connection))])
  }

  function add(type) {
    history.remember()

    const from = palette?.from ? palette : null
    const block = createBlock(type, graph, from)

    setNodes(current => [...current.map(node => ({ ...node, selected: false })), { ...toNode(block), selected: true }])
    if (from) addLine({ source: from.from, sourceHandle: from.port, target: block.id })
    setPalette(null)
  }

  function pick(target) {
    history.remember()
    addLine({ source: palette.from, sourceHandle: palette.port, target })
    setPalette(null)
  }

  function changeBlock(block) {
    history.remember(`change:${block.id}`)
    setNodes(current => current.map(node => (node.id === block.id ? { ...node, data: { ...node.data, block } } : node)))
  }

  function removeBlock(id) {
    history.remember()
    setNodes(current => current.filter(node => node.id !== id))
    setEdges(current => dropLooseLines(current.filter(edge => edge.source !== id && edge.target !== id)))
  }

  function removeLine(line) {
    history.remember()
    setEdges(current => dropLooseLines(current.filter(edge => edge.data.line !== line)))
  }

  function setTries(blockId, max) {
    const isChanging = edges.some(edge => edge.source === blockId && edge.data.line.max && edge.data.line.max !== max)

    if (!isChanging) return

    history.remember()
    setEdges(current => withTries(current, blockId, max))
  }

  function connect(connection) {
    history.remember()
    addLine(connection)
  }

  function changeNodes(changes) {
    const moved = changes.find(change => change.type === 'position')
    const isDropped = changes.some(change => change.type === 'position' && change.dragging === false)

    if (changes.some(change => change.type === 'select')) history.endGesture()
    if (moved) history.remember(`move:${moved.id}`)
    if (changes.some(change => change.type === 'remove')) history.remember()

    onNodesChange(changes)

    if (isDropped) history.endGesture()
  }

  function changeEdges(changes) {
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
    undo: history.undo,
    add,
    pick,
    changeBlock,
    removeBlock,
    removeLine,
    setTries,
    connect,
    changeNodes,
    changeEdges,
  }
}

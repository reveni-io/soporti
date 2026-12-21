import { useState } from 'react'
import { Background, Controls, ReactFlow } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import Icon from '../../../../common/Icon/Icon.jsx'
import { isStartBlock } from '../../block-catalog.js'
import BlockPalette from '../BlockPalette/BlockPalette.jsx'
import FlowBlockNode from '../FlowBlockNode/FlowBlockNode.jsx'
import { canConnect, portsOf } from '../flow-graph.js'
import './FlowCanvas.css'

const NODE_TYPES = { block: FlowBlockNode }
const FIT_VIEW_OPTIONS = { padding: 0.2 }
const ADD_ICON_SIZE = 16

function isLit(edge, marks) {
  return Boolean(marks?.ports.has(`${edge.source}:${edge.sourceHandle}`))
}

export default function FlowCanvas({ nodes, edges, marks, onNodesChange, onEdgesChange, onConnect, onAdd, children }) {
  const [isPaletteOpen, setIsPaletteOpen] = useState(false)
  const lines = edges.map(edge => edge.data.line)
  const shownNodes = nodes.map(node => ({
    ...node,
    data: {
      ...node.data,
      ports: portsOf(node.data.block, { lines, isSelected: Boolean(node.selected) }),
      mark: marks?.blocks[node.id] ?? null,
    },
  }))
  const shownEdges = edges.map(edge => ({ ...edge, animated: isLit(edge, marks) }))

  function handleAdd(type) {
    onAdd(type)
    setIsPaletteOpen(false)
  }

  function isValidConnection(connection) {
    return canConnect(nodes, lines, connection)
  }

  return (
    <section className="flow-canvas" aria-label="Canvas">
      <ReactFlow
        nodes={shownNodes}
        edges={shownEdges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        fitView
        fitViewOptions={FIT_VIEW_OPTIONS}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
      {nodes.length === 0 && <p className="flow-canvas__empty">Add the block that starts the flow.</p>}
      <button
        type="button"
        className="btn btn--secondary flow-canvas__add"
        aria-expanded={isPaletteOpen}
        onClick={() => setIsPaletteOpen(isOpen => !isOpen)}
      >
        <Icon name="plus" size={ADD_ICON_SIZE} />
        Add block
      </button>
      {isPaletteOpen && (
        <BlockPalette
          hasStart={nodes.some(node => isStartBlock(node.data.block))}
          onAdd={handleAdd}
          onClose={() => setIsPaletteOpen(false)}
        />
      )}
      {children}
    </section>
  )
}

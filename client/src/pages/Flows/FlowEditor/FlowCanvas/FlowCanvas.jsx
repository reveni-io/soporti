import { Background, Controls, ReactFlow } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import Icon from '../../../../common/Icon/Icon.jsx'
import { FLOW_FIT_VIEW_OPTIONS, FLOW_MIN_ZOOM, FLOW_NODE_TYPE } from '../../../../constants.js'
import BlockPalette from '../BlockPalette/BlockPalette.jsx'
import FlowBlockNode from '../../FlowBlockNode/FlowBlockNode.jsx'
import { canConnect, paletteFromDrop } from '../../flow-graph.js'
import { useCanvasView } from '../hooks/useCanvasView/useCanvasView.js'
import './FlowCanvas.css'

const NODE_TYPES = { [FLOW_NODE_TYPE]: FlowBlockNode }

const ADD_ICON_SIZE = 16

export default function FlowCanvas({
  nodes,
  edges,
  marks,
  palette,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onPalette,
  onAdd,
  onPick,
  children,
}) {
  const { lines, shownNodes, shownEdges, hasStart, isBlockFull, isLineFull, targets } = useCanvasView({
    nodes,
    edges,
    marks,
    palette,
  })

  function handleConnectEnd(_event, connection) {
    const opened = paletteFromDrop(connection)

    if (opened) onPalette(opened)
  }

  function handleTogglePalette() {
    onPalette(palette ? null : {})
  }

  function isValidConnection(connection) {
    return canConnect(nodes, lines, connection)
  }

  return (
    <section className="flow-canvas" aria-label="Canvas">
      <ReactFlow
        className="flows__diagram"
        nodes={shownNodes}
        edges={shownEdges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onConnectEnd={handleConnectEnd}
        isValidConnection={isValidConnection}
        fitView
        minZoom={FLOW_MIN_ZOOM}
        fitViewOptions={FLOW_FIT_VIEW_OPTIONS}
      >
        <Background />
        <Controls position="top-right" showInteractive={false} />
      </ReactFlow>
      {nodes.length === 0 && <p className="flow-canvas__empty">Add the block that starts the flow.</p>}
      <button
        type="button"
        className="btn btn--secondary btn--sm flow-canvas__add"
        aria-expanded={Boolean(palette)}
        onClick={handleTogglePalette}
      >
        <Icon name="plus" size={ADD_ICON_SIZE} />
        Add block
      </button>
      {palette && (
        <BlockPalette
          isNext={Boolean(palette.from)}
          hasStart={hasStart}
          isBlockFull={isBlockFull}
          isLineFull={isLineFull}
          targets={targets}
          onAdd={onAdd}
          onPick={onPick}
          onClose={() => onPalette(null)}
        />
      )}
      {children}
    </section>
  )
}

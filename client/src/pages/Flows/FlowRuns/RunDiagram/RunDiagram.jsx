import { Background, Controls, ReactFlow } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { FLOW_FIT_VIEW_OPTIONS, FLOW_MIN_ZOOM, FLOW_NODE_TYPE } from '../../../../constants.js'
import FlowBlockNode from '../../FlowBlockNode/FlowBlockNode.jsx'
import { useRunDiagram } from '../hooks/useRunDiagram/useRunDiagram.js'
import './RunDiagram.css'

const NODE_TYPES = { [FLOW_NODE_TYPE]: FlowBlockNode }

export default function RunDiagram({ graph, marks, onPickBlock }) {
  const { nodes, edges } = useRunDiagram({ graph, marks })

  function handleNodeClick(_event, node) {
    onPickBlock(node.id)
  }

  return (
    <section className="run-diagram" aria-label="Flow">
      <ReactFlow
        className="flows__diagram"
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        onNodeClick={handleNodeClick}
        fitView
        minZoom={FLOW_MIN_ZOOM}
        fitViewOptions={FLOW_FIT_VIEW_OPTIONS}
      >
        <Background />
        <Controls position="top-right" showInteractive={false} />
      </ReactFlow>
    </section>
  )
}

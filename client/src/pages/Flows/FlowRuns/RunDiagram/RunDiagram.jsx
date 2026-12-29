import { Background, Controls, ReactFlow } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import FlowBlockNode from '../../FlowEditor/FlowBlockNode/FlowBlockNode.jsx'
import { markEdges, markNodes, toEdge, toNode } from '../../FlowEditor/flow-graph.js'
import './RunDiagram.css'

const NODE_TYPES = { block: FlowBlockNode }
const FIT_VIEW_OPTIONS = { padding: 0.2, maxZoom: 1 }

export default function RunDiagram({ graph, marks, onPickBlock }) {
  const nodes = markNodes(graph.blocks.map(toNode), { lines: graph.lines, marks })
  const edges = markEdges(graph.lines.map(toEdge), marks)

  return (
    <section className="run-diagram" aria-label="Flow">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        onNodeClick={(_event, node) => onPickBlock(node.id)}
        fitView
        fitViewOptions={FIT_VIEW_OPTIONS}
      >
        <Background />
        <Controls position="top-right" showInteractive={false} />
      </ReactFlow>
    </section>
  )
}

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ReactFlowProvider, useEdgesState, useNodesState } from '@xyflow/react'
import Icon from '../../../common/Icon/Icon.jsx'
import { ROUTES } from '../../../router/constants.js'
import { isUnauthorized, setFlowEnabled } from '../../../services/services.js'
import FlowCanvas from './FlowCanvas/FlowCanvas.jsx'
import { connectLine, createBlock, toEdge, toGraph, toNode } from './flow-graph.js'
import { useFlow } from './hooks/useFlow/useFlow.js'
import { useFlowSave } from './hooks/useFlowSave/useFlowSave.js'
import './FlowEditor.css'

const BACK_ICON_SIZE = 20
const NAME_MAX_LENGTH = 80

function describeSave({ isSaving, error }) {
  if (error) return `Not saved: ${error}`

  return isSaving ? 'Saving…' : 'Saved'
}

export default function FlowEditor({ flowId, token, onLogout }) {
  const { flow, loading, error } = useFlow(token, flowId, onLogout)

  if (loading) return <p className="flow-editor__muted">Loading...</p>
  if (error) return <p className="alert alert--error flow-editor__muted">{error}</p>

  return (
    <ReactFlowProvider>
      <FlowWorkbench flow={flow} token={token} onLogout={onLogout} />
    </ReactFlowProvider>
  )
}

function FlowWorkbench({ flow, token, onLogout }) {
  const [name, setName] = useState(flow.name)
  const [enabled, setEnabled] = useState(flow.enabled)
  const [notice, setNotice] = useState(null)
  const [nodes, setNodes, onNodesChange] = useNodesState(flow.graph.blocks.map(toNode))
  const [edges, setEdges, onEdgesChange] = useEdgesState(flow.graph.lines.map(toEdge))
  const graph = toGraph(nodes, edges)
  const saveStatus = useFlowSave({
    token,
    flowId: flow.id,
    draft: { name, graph },
    onSaved: saved => setEnabled(saved.enabled),
    onLogout,
  })

  async function handleToggle() {
    try {
      const { flow: saved } = await setFlowEnabled(token, flow.id, !enabled)
      setEnabled(saved.enabled)
      setNotice(null)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setNotice(err.message)
    }
  }

  function handleAdd(type) {
    setNodes(current => [...current, toNode(createBlock(type, graph.blocks))])
  }

  function handleConnect(connection) {
    setEdges(current => [...current, toEdge(connectLine(graph.lines, connection))])
  }

  return (
    <div className="flow-editor">
      <header className="flow-editor__header">
        <Link className="flow-editor__back page-back" to={ROUTES.FLOWS} aria-label="Back to flows">
          <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
          <span className="page-back__label">&larr; Flows</span>
        </Link>
        <input
          className="input flow-editor__name"
          aria-label="Flow name"
          value={name}
          maxLength={NAME_MAX_LENGTH}
          onChange={event => setName(event.target.value)}
        />
        <p className="flow-editor__status" role="status">
          {describeSave(saveStatus)}
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          className="chip chip--pill flow-editor__switch"
          onClick={handleToggle}
        >
          {enabled ? 'On' : 'Off'}
        </button>
      </header>
      {notice && <p className="alert alert--error flow-editor__notice">{notice}</p>}
      <FlowCanvas
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onAdd={handleAdd}
      />
    </div>
  )
}

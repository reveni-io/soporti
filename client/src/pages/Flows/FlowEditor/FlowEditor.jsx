import { ReactFlowProvider } from '@xyflow/react'
import FlowWorkbench from './FlowWorkbench/FlowWorkbench.jsx'
import { useFlow } from '../hooks/useFlow/useFlow.js'
import './FlowEditor.css'

export default function FlowEditor({ flowId, token, onLogout }) {
  const { flow, loading, error } = useFlow(token, flowId, onLogout)

  if (loading) return <p className="flow-editor__muted">Loading...</p>
  if (error) return <p className="alert alert--error flow-editor__notice">{error}</p>

  return (
    <ReactFlowProvider>
      <FlowWorkbench flow={flow} token={token} onLogout={onLogout} />
    </ReactFlowProvider>
  )
}

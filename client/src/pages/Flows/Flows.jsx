import { useAuth } from '../../hooks/useAuth/useAuth.js'
import FlowEditor from './FlowEditor/FlowEditor.jsx'
import FlowList from './FlowList/FlowList.jsx'
import FlowRuns from './FlowRuns/FlowRuns.jsx'
import './Flows.css'

export default function Flows({ flowId, view }) {
  const { token, logout } = useAuth()

  if (flowId && view === 'runs') return <FlowRuns key={flowId} flowId={flowId} token={token} onLogout={logout} />
  if (flowId) return <FlowEditor key={flowId} flowId={flowId} token={token} onLogout={logout} />

  return <FlowList token={token} onLogout={logout} />
}

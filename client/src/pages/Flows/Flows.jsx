import { useAuth } from '../../hooks/useAuth/useAuth.js'
import FlowEditor from './FlowEditor/FlowEditor.jsx'
import FlowList from './FlowList/FlowList.jsx'
import './Flows.css'

export default function Flows({ flowId }) {
  const { token, logout } = useAuth()

  if (flowId) return <FlowEditor key={flowId} flowId={flowId} token={token} onLogout={logout} />

  return <FlowList token={token} onLogout={logout} />
}

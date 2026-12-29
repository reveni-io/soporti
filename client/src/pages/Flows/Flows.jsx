import { FLOW_VIEW_ASK, FLOW_VIEW_RUNS } from '../../constants.js'
import { useAuth } from '../../hooks/useAuth/useAuth.js'
import FlowAsk from './FlowAsk/FlowAsk.jsx'
import FlowEditor from './FlowEditor/FlowEditor.jsx'
import FlowList from './FlowList/FlowList.jsx'
import FlowRuns from './FlowRuns/FlowRuns.jsx'
import './Flows.css'

export default function Flows({ flowId, askId, view }) {
  const { token, logout } = useAuth()

  if (askId && view === FLOW_VIEW_ASK) return <FlowAsk key={askId} askId={askId} token={token} onLogout={logout} />
  if (flowId && view === FLOW_VIEW_RUNS)
    return <FlowRuns key={flowId} flowId={flowId} token={token} onLogout={logout} />
  if (flowId) return <FlowEditor key={flowId} flowId={flowId} token={token} onLogout={logout} />

  return <FlowList token={token} onLogout={logout} />
}

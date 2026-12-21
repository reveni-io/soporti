import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../../../common/Icon/Icon.jsx'
import { ROUTES } from '../../../router/constants.js'
import { createFlow, isUnauthorized } from '../../../services/services.js'
import { askHeadline, describeStart, flowAskPath, flowPath, formatWhen } from '../block-catalog.js'
import { useFlows } from '../hooks/useFlows/useFlows.js'
import { FLOW_TEMPLATES } from './flow-templates.js'
import { useFlowAsks } from './hooks/useFlowAsks/useFlowAsks.js'
import './FlowList.css'

const BACK_ICON_SIZE = 20
const NEW_FLOW = { name: 'New flow', graph: { blocks: [], lines: [] } }

export default function FlowList({ token, onLogout }) {
  const navigate = useNavigate()
  const { flows, loading, error } = useFlows(token, onLogout)
  const { asks, error: asksError } = useFlowAsks(token, onLogout)
  const [createError, setCreateError] = useState(null)

  async function handleCreate(draft) {
    try {
      const { flow } = await createFlow(token, draft)
      navigate(flowPath(flow.id))
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setCreateError(err.message)
    }
  }

  return (
    <div className="flow-list">
      <header className="flow-list__header">
        <Link className="flow-list__back page-back" to={ROUTES.CHAT} aria-label="Back to chat">
          <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
          <span className="page-back__label">&larr; Chat</span>
        </Link>
        <div className="flow-list__intro">
          <h1 className="flow-list__title">Flows</h1>
          <p className="flow-list__lead">
            Draw the steps, and Soporti follows them every time: who looks at what, what is decided and where the result
            goes.
          </p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => handleCreate(NEW_FLOW)}>
          New flow
        </button>
      </header>

      <main className="flow-list__body">
        {createError && <p className="alert alert--error">{createError}</p>}
        <WaitingAsks asks={asks} error={asksError} />
        <FlowTable flows={flows} loading={loading} error={error} />
        <section aria-label="Start from one that works">
          <h2 className="flow-list__subtitle">Start from one that works</h2>
          <ul className="flow-list__templates">
            {FLOW_TEMPLATES.map(template => (
              <li key={template.name}>
                <button
                  type="button"
                  className="card flow-list__template"
                  onClick={() => handleCreate({ name: template.name, graph: template.build() })}
                >
                  <b>{template.name}</b>
                  <span className="flow-list__meta">{template.about}</span>
                  <span className="flow-list__meta flow-list__uses">{template.uses}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  )
}

function WaitingAsks({ asks, error }) {
  if (error) return <p className="alert alert--error">{error}</p>
  if (asks.length === 0) return null

  return (
    <section className="flow-list__waiting" aria-label="Waiting for you">
      <h2 className="flow-list__subtitle">Waiting for you</h2>
      <ul className="flow-list__asks">
        {asks.map(ask => (
          <li key={ask.id} className="flow-list__ask">
            <Link className="flow-list__name" to={flowAskPath(ask.id)}>
              {askHeadline(ask)}
            </Link>
            <span className="flow-list__meta">
              {ask.flowName}, {formatWhen(ask.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function FlowTable({ flows, loading, error }) {
  if (loading) return <p className="flow-list__muted">Loading...</p>
  if (error) return <p className="alert alert--error">{error}</p>
  if (flows.length === 0) return <p className="flow-list__muted">No flows yet. Start one with “New flow”.</p>

  return (
    <table className="flow-list__table">
      <thead>
        <tr>
          <th scope="col">Flow</th>
          <th scope="col">Starts with</th>
          <th scope="col">State</th>
        </tr>
      </thead>
      <tbody>
        {flows.map(flow => (
          <tr key={flow.id}>
            <th scope="row">
              <Link className="flow-list__name" to={flowPath(flow.id)}>
                {flow.name}
              </Link>
            </th>
            <td>{describeStart(flow.graph)}</td>
            <td>
              <span className={flow.enabled ? 'badge badge--success' : 'badge'}>{flow.enabled ? 'On' : 'Off'}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

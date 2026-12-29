import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Icon from '../../../common/Icon/Icon.jsx'
import { ROUTES } from '../../../router/constants.js'
import { createFlow, getFlowTemplates, isUnauthorized } from '../../../services/services.js'
import { useAuthedResource } from '../../../hooks/useAuthedResource/useAuthedResource.js'
import { useFlowAsks } from '../../../hooks/useFlowAsks/useFlowAsks.js'
import { describeStart, flowPath } from '../block-catalog.js'
import { useFlows } from '../hooks/useFlows/useFlows.js'
import { FLOW_TEMPLATES } from './flow-templates.js'
import { describeLastRun } from './last-run.js'
import ImportFlow from './ImportFlow/ImportFlow.jsx'
import WaitingAsks from './WaitingAsks/WaitingAsks.jsx'
import './FlowList.css'

const BACK_ICON_SIZE = 20
const NEW_FLOW = { name: 'New flow', graph: { blocks: [], lines: [] } }
const NO_TEMPLATES = []

function toCard(template) {
  return {
    key: template.id,
    name: template.name,
    about: template.about,
    uses: `${template.graph.blocks.length} blocks · Shared in Soporti`,
    build: () => template.graph,
  }
}

export default function FlowList({ token, onLogout }) {
  const navigate = useNavigate()
  const { flows, loading, error } = useFlows(token, onLogout)
  const { asks, error: asksError } = useFlowAsks(token, onLogout)
  const [createError, setCreateError] = useState(null)
  const shared = useAuthedResource(getFlowTemplates, { key: 'templates', token, initialValue: NO_TEMPLATES })
  const templates = [...shared.map(toCard), ...FLOW_TEMPLATES]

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
        <div className="flow-list__actions">
          <ImportFlow onImport={handleCreate} />
          <button type="button" className="btn btn--primary" onClick={() => handleCreate(NEW_FLOW)}>
            New flow
          </button>
        </div>
      </header>

      <main className="flow-list__body">
        {createError && <p className="alert alert--error">{createError}</p>}
        <WaitingAsks asks={asks} error={asksError} token={token} onLogout={onLogout} />
        <FlowTable flows={flows} loading={loading} error={error} />
        <section aria-label="Start from one that works">
          <h2 className="flow-list__subtitle">Start from one that works</h2>
          <ul className="flow-list__templates">
            {templates.map(template => (
              <li key={template.key ?? template.name}>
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
          <th scope="col">Last run</th>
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
              <LastRun flow={flow} />
            </td>
            <td>
              <FlowState flow={flow} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function LastRun({ flow }) {
  const lastRun = describeLastRun(flow)

  if (!lastRun) return <span className="flow-list__meta">Not run yet</span>

  return (
    <span className="flow-list__last">
      {lastRun.when}
      <Link className="flow-list__meta" to={lastRun.to}>
        {lastRun.label}
      </Link>
    </span>
  )
}

function FlowState({ flow }) {
  if (flow.lastRun?.status === 'failed') return <span className="badge badge--warning">Failed</span>

  return <span className={flow.enabled ? 'badge badge--success' : 'badge'}>{flow.enabled ? 'On' : 'Off'}</span>
}

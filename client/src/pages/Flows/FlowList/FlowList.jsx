import { Link } from 'react-router-dom'
import Icon from '../../../common/Icon/Icon.jsx'
import { FLOW_RUN_FAILED } from '../../../constants.js'
import { ROUTES } from '../../../router/constants.js'
import { useFlowAsks } from '../../../hooks/useFlowAsks/useFlowAsks.js'
import { describeStart, flowPath } from '../block-catalog.js'
import { useFlows } from '../../../hooks/useFlows/useFlows.js'
import { describeLastRun } from './last-run.js'
import { useFlowCreate } from './hooks/useFlowCreate/useFlowCreate.js'
import { useFlowTemplates } from './hooks/useFlowTemplates/useFlowTemplates.js'
import ImportFlow from './ImportFlow/ImportFlow.jsx'
import WaitingAsks from './WaitingAsks/WaitingAsks.jsx'
import './FlowList.css'

const BACK_ICON_SIZE = 20

const NEW_FLOW = { name: 'New flow', graph: { blocks: [], lines: [] } }

const WAIT_ROWS = ['first', 'second']
const WAIT_CELLS = ['flow', 'start', 'last', 'state']

const ON_BADGE = { className: 'badge badge--success', label: 'On' }
const OFF_BADGE = { className: 'badge', label: 'Off' }

export default function FlowList({ token, onLogout }) {
  const { flows, loading, error } = useFlows(token, onLogout)
  const { asks, loading: asksLoading, error: asksError } = useFlowAsks(token, onLogout)
  const creator = useFlowCreate({ token, onLogout })
  const { templates, loading: templatesLoading } = useFlowTemplates(token, onLogout)

  function handleTemplatePick(template) {
    creator.handleCreate({ name: template.name, graph: template.build() }, { isTemplate: true })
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
          <ImportFlow isBusy={creator.isCreating} onImport={creator.handleCreate} />
          <button
            type="button"
            className="btn btn--primary"
            disabled={creator.isCreating}
            onClick={() => creator.handleCreate(NEW_FLOW)}
          >
            New flow
          </button>
        </div>
      </header>

      <main className="flow-list__body">
        {creator.error && !creator.isTemplateError && <p className="alert alert--error">{creator.error}</p>}
        <FlowListBody
          isLoading={loading || asksLoading || templatesLoading}
          flows={flows}
          error={error}
          waiting={<WaitingAsks asks={asks} error={asksError} token={token} onLogout={onLogout} />}
        >
          <section aria-label="Start from one that works">
            <h2 className="flow-list__subtitle">Start from one that works</h2>
            {creator.error && creator.isTemplateError && <p className="alert alert--error">{creator.error}</p>}
            <ul className="flow-list__templates">
              {templates.map(template => (
                <li key={template.key ?? template.name}>
                  <button
                    type="button"
                    className="card flow-list__template"
                    disabled={creator.isCreating}
                    onClick={() => handleTemplatePick(template)}
                  >
                    <b>{template.name}</b>
                    <span className="flow-list__meta">{template.about}</span>
                    <span className="flow-list__meta flow-list__uses">{template.uses}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </FlowListBody>
      </main>
    </div>
  )
}

function FlowListBody({ isLoading, flows, error, waiting, children }) {
  if (isLoading) return <FlowTableWait />

  return (
    <>
      {waiting}
      <FlowTable flows={flows} error={error} />
      {children}
    </>
  )
}

function FlowTableHead() {
  return (
    <thead>
      <tr>
        <th scope="col">Flow</th>
        <th scope="col">Starts with</th>
        <th scope="col">Last run</th>
        <th scope="col">State</th>
      </tr>
    </thead>
  )
}

function FlowTableWait() {
  return (
    <table className="flow-list__table" aria-busy="true" aria-label="Loading your flows">
      <FlowTableHead />
      <tbody>
        {WAIT_ROWS.map(row => (
          <tr key={row}>
            {WAIT_CELLS.map(cell => (
              <td key={cell}>
                <span className="flow-list__bar" />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function FlowTable({ flows, error }) {
  if (error) return <p className="alert alert--error">{error}</p>
  if (flows.length === 0) return <p className="flow-list__muted">No flows yet. Start one with “New flow”.</p>

  return (
    <table className="flow-list__table">
      <FlowTableHead />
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
  if (flow.lastRun?.status === FLOW_RUN_FAILED) return <span className="badge badge--warning">Failed</span>

  const { className, label } = flow.enabled ? ON_BADGE : OFF_BADGE

  return <span className={className}>{label}</span>
}

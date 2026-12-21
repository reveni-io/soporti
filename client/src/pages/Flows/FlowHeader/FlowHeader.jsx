import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../../common/Icon/Icon.jsx'
import { useEscapeKey } from '../../../hooks/useEscapeKey/useEscapeKey.js'
import { ROUTES } from '../../../router/constants.js'
import { describeStart, flowPath, flowRunsPath } from '../block-catalog.js'
import { useFlows } from '../hooks/useFlows/useFlows.js'
import './FlowHeader.css'

const BACK_ICON_SIZE = 20
const SWITCH_ICON_SIZE = 16

export default function FlowHeader({ flowId, current, token, onLogout, children }) {
  return (
    <header className="flow-header">
      <Link className="flow-header__back page-back" to={ROUTES.FLOWS} aria-label="Back to flows">
        <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
        <span className="page-back__label">&larr; Flows</span>
      </Link>
      {children}
      <FlowSwitcher flowId={flowId} current={current} token={token} onLogout={onLogout} />
      <nav className="flow-header__tabs" aria-label="Flow">
        <Link
          className="flow-header__tab"
          to={flowPath(flowId)}
          aria-current={current === 'editor' ? 'page' : undefined}
        >
          Editor
        </Link>
        <Link
          className="flow-header__tab"
          to={flowRunsPath(flowId)}
          aria-current={current === 'runs' ? 'page' : undefined}
        >
          Runs
        </Link>
      </nav>
    </header>
  )
}

function FlowSwitcher({ flowId, current, token, onLogout }) {
  const [isOpen, setIsOpen] = useState(false)
  const { flows } = useFlows(token, onLogout)
  const others = flows.filter(flow => flow.id !== flowId)
  const close = useCallback(() => setIsOpen(false), [])

  useEscapeKey(close)

  if (others.length === 0) return null

  return (
    <div className="flow-header__switch">
      <button
        type="button"
        className="btn btn--secondary btn--sm"
        aria-label="Other flows"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(open => !open)}
      >
        <Icon name="chevron-down" size={SWITCH_ICON_SIZE} />
      </button>
      {isOpen && (
        <ul className="card card--floating flow-header__menu">
          {others.map(flow => (
            <li key={flow.id}>
              <Link
                className="flow-header__item"
                to={current === 'runs' ? flowRunsPath(flow.id) : flowPath(flow.id)}
                onClick={close}
              >
                <b>{flow.name}</b>
                <span className="flow-header__about">{describeStart(flow.graph)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

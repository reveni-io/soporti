import { Link } from 'react-router-dom'
import Icon from '../../../common/Icon/Icon.jsx'
import { FLOW_VIEW_EDITOR, FLOW_VIEW_RUNS } from '../../../constants.js'
import { ROUTES } from '../../../router/constants.js'
import { flowPath, flowRunsPath } from '../block-catalog.js'
import FlowSwitcher from './FlowSwitcher/FlowSwitcher.jsx'
import './FlowHeader.css'

const BACK_ICON_SIZE = 20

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
          aria-current={current === FLOW_VIEW_EDITOR ? 'page' : undefined}
        >
          Editor
        </Link>
        <Link
          className="flow-header__tab"
          to={flowRunsPath(flowId)}
          aria-current={current === FLOW_VIEW_RUNS ? 'page' : undefined}
        >
          Runs
        </Link>
      </nav>
    </header>
  )
}

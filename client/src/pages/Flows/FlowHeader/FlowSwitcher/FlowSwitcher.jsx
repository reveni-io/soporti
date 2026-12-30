import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import { FLOW_VIEW_RUNS } from '../../../../constants.js'
import { useEscapeKey } from '../../../../hooks/useEscapeKey/useEscapeKey.js'
import { describeStart, flowPath, flowRunsPath } from '../../block-catalog.js'
import { useFlows } from '../../../../hooks/useFlows/useFlows.js'
import './FlowSwitcher.css'

const SWITCH_ICON_SIZE = 16

export default function FlowSwitcher({ flowId, current, token, onLogout }) {
  const [isOpen, setIsOpen] = useState(false)
  const { flows } = useFlows(token, onLogout)
  const others = flows.filter(flow => flow.id !== flowId)
  const isEmpty = others.length === 0
  const close = useCallback(() => setIsOpen(false), [])

  useEscapeKey(close)

  function handleToggle() {
    setIsOpen(open => !open)
  }

  return (
    <div className={isEmpty ? 'flow-switcher flow-switcher--empty' : 'flow-switcher'} aria-hidden={isEmpty}>
      <button
        type="button"
        className="btn btn--secondary btn--sm"
        aria-label="Other flows"
        aria-expanded={isOpen}
        disabled={isEmpty}
        onClick={handleToggle}
      >
        <Icon name="chevron-down" size={SWITCH_ICON_SIZE} />
      </button>
      {isOpen && !isEmpty && (
        <ul className="card card--floating flow-switcher__menu">
          {others.map(flow => (
            <li key={flow.id}>
              <Link
                className="flow-switcher__item"
                to={current === FLOW_VIEW_RUNS ? flowRunsPath(flow.id) : flowPath(flow.id)}
                onClick={close}
              >
                <b>{flow.name}</b>
                <span className="flow-switcher__about">{describeStart(flow.graph)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

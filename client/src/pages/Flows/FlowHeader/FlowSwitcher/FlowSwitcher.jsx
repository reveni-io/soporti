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
  const { flows, loading, error } = useFlows(token, onLogout)
  const others = flows.filter(flow => flow.id !== flowId)
  const isUnavailable = loading || others.length === 0
  const handleClose = useCallback(() => setIsOpen(false), [])

  useEscapeKey(handleClose)

  function handleToggle() {
    setIsOpen(open => !open)
  }

  if (error) {
    return (
      <div className="flow-switcher flow-switcher--error">
        <SwitchButton isOpen={false} isDisabled onToggle={handleToggle} />
        <span className="alert alert--error flow-switcher__error">{error}</span>
      </div>
    )
  }

  if (isUnavailable) {
    return (
      <div className="flow-switcher flow-switcher--empty" aria-hidden>
        <SwitchButton isOpen={false} isDisabled onToggle={handleToggle} />
      </div>
    )
  }

  return (
    <div className="flow-switcher">
      <SwitchButton isOpen={isOpen} isDisabled={false} onToggle={handleToggle} />
      {isOpen && (
        <ul className="card card--floating flow-switcher__menu">
          {others.map(flow => (
            <li key={flow.id}>
              <Link
                className="flow-switcher__item"
                to={current === FLOW_VIEW_RUNS ? flowRunsPath(flow.id) : flowPath(flow.id)}
                onClick={handleClose}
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

function SwitchButton({ isOpen, isDisabled, onToggle }) {
  return (
    <button
      type="button"
      className="btn btn--secondary btn--sm"
      aria-label="Other flows"
      aria-expanded={isOpen}
      disabled={isDisabled}
      onClick={onToggle}
    >
      <Icon name="chevron-down" size={SWITCH_ICON_SIZE} />
    </button>
  )
}

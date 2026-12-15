import { useState } from 'react'
import Icon from '../../../../../common/Icon/Icon.jsx'
import { useAuthedConfig } from '../../../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { getZendeskViews } from '../../../../../services/services.js'
import './ZendeskViewPicker.css'

const ICON_SIZE = 14

function matchesQuery(view, query) {
  return view.title.toLowerCase().includes(query.trim().toLowerCase())
}

function toggleView(selected, view) {
  const id = String(view.id)
  if (selected.some(entry => entry.id === id)) return selected.filter(entry => entry.id !== id)

  return [...selected, { id, title: view.title }]
}

export default function ZendeskViewPicker({ token, onLogout, selected, onChange }) {
  const { config, error } = useAuthedConfig(getZendeskViews, token, onLogout)
  const [isOpen, setIsOpen] = useState(selected.length === 0)
  const [query, setQuery] = useState('')

  function handleToggle(view) {
    onChange(toggleView(selected, view))
  }

  function handleRemove(view) {
    onChange(selected.filter(entry => entry.id !== view.id))
  }

  return (
    <div className="view-picker">
      <div className="view-picker__chosen">
        {selected.map(view => (
          <span key={view.id} className="chip chip--pill view-picker__chip">
            {view.title || `View ${view.id}`}
            <button
              type="button"
              className="view-picker__remove"
              aria-label={`Remove the view ${view.title || view.id}`}
              onClick={() => handleRemove(view)}
            >
              <Icon name="close" size={ICON_SIZE} />
            </button>
          </span>
        ))}
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
        >
          {isOpen ? 'Done' : '+ Add a view'}
        </button>
      </div>

      {isOpen && (
        <div className="view-picker__panel">
          <input
            type="search"
            className="input view-picker__search"
            aria-label="Search views"
            placeholder="Search your views"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
          <ViewOptions views={config?.views} error={error} query={query} selected={selected} onToggle={handleToggle} />
          <p className="view-picker__note">The active views your Zendesk connection can see, straight from Zendesk.</p>
        </div>
      )}
    </div>
  )
}

function ViewOptions({ views, error, query, selected, onToggle }) {
  if (error) return <p className="alert alert--error">{error}</p>
  if (!views) return <p className="view-picker__empty">Loading your views…</p>

  const matches = views.filter(view => matchesQuery(view, query))
  if (matches.length === 0) return <p className="view-picker__empty">No view matches.</p>

  return (
    <ul className="view-picker__options">
      {matches.map(view => {
        const isSelected = selected.some(entry => entry.id === String(view.id))

        return (
          <li key={view.id}>
            <button
              type="button"
              className="view-picker__option"
              aria-pressed={isSelected}
              onClick={() => onToggle(view)}
            >
              <span className="view-picker__check" aria-hidden="true">
                {isSelected && <Icon name="check" size={ICON_SIZE} />}
              </span>
              <span className="view-picker__title">{view.title}</span>
              {view.personal && <span className="badge">Personal</span>}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

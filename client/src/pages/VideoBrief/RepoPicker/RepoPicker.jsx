import { useId, useState } from 'react'
import './RepoPicker.css'

const MAX_REPOS = 5
const PATH_PLACEHOLDER = 'apps/dashboard'
const ENTER_KEY = 'Enter'

function matchesRepo(repo, query) {
  return [repo.fullName, repo.description, repo.language].some(value => value?.toLowerCase().includes(query))
}

function keepFormOnEnter(event) {
  if (event.key === ENTER_KEY) event.preventDefault()
}

export default function RepoPicker({ repos, loading, error, selected, path, selectionError, onToggle, onPathChange }) {
  const [search, setSearch] = useState('')
  const headingId = useId()
  const query = search.trim().toLowerCase()
  const visibleRepos = query ? repos.filter(repo => matchesRepo(repo, query)) : repos

  return (
    <section className="card repo-picker" aria-labelledby={headingId}>
      <div className="repo-picker__header">
        <h2 id={headingId} className="repo-picker__title">
          Repos to read
        </h2>
        <span className="repo-picker__count">
          {selected.length} of {MAX_REPOS}
        </span>
      </div>

      <div className="repo-picker__fields">
        <label className="repo-picker__field repo-picker__field--search">
          <span className="repo-picker__label">Find a repo</span>
          <input
            type="search"
            className="input"
            placeholder="Name, language or description"
            value={search}
            onChange={event => setSearch(event.target.value)}
            onKeyDown={keepFormOnEnter}
          />
        </label>
        <label className="repo-picker__field">
          <span className="repo-picker__label">
            Folder <span className="repo-picker__optional">optional</span>
          </span>
          <input
            className="input"
            placeholder={PATH_PLACEHOLDER}
            value={path}
            onChange={event => onPathChange(event.target.value)}
            onKeyDown={keepFormOnEnter}
          />
        </label>
      </div>

      {selectionError && <p className="repo-picker__error">{selectionError}</p>}

      {selected.length > 0 && (
        <ul className="repo-picker__selected" aria-label="Selected repos">
          {selected.map(fullName => (
            <li key={fullName} className="chip chip--pill">
              {fullName}
              <button
                type="button"
                className="repo-picker__remove"
                aria-label={`Remove ${fullName}`}
                onClick={() => onToggle(fullName)}
              >
                &times;
              </button>
            </li>
          ))}
        </ul>
      )}

      <RepoOptions repos={visibleRepos} loading={loading} error={error} selected={selected} onToggle={onToggle} />
    </section>
  )
}

function RepoOptions({ repos, loading, error, selected, onToggle }) {
  const isFull = selected.length >= MAX_REPOS

  if (loading) return <p className="repo-picker__status">Loading repos...</p>
  if (error) return <p className="alert alert--error">{error}</p>
  if (repos.length === 0) return <p className="repo-picker__status">No repos match.</p>

  return (
    <ul className="repo-picker__list">
      {repos.map(repo => {
        const isSelected = selected.includes(repo.fullName)
        return (
          <li key={repo.fullName} className="repo-picker__item">
            <label className="repo-picker__option">
              <input
                type="checkbox"
                className="repo-picker__checkbox"
                checked={isSelected}
                disabled={isFull && !isSelected}
                onChange={() => onToggle(repo.fullName)}
              />
              <span className="repo-picker__name">{repo.fullName}</span>
              {repo.description && <span className="repo-picker__about">{repo.description}</span>}
            </label>
          </li>
        )
      })}
    </ul>
  )
}

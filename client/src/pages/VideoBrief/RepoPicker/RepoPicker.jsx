import { useEffect, useId, useRef, useState } from 'react'
import { VIDEO_MAX_REPOS } from '../../../constants.js'
import './RepoPicker.css'

const PATH_PLACEHOLDER = 'apps/dashboard'
const ENTER_KEY = 'Enter'
const LOCKED_REPO_NOTE = 'read for the pull request'

function matchesRepo(repo, query) {
  return [repo.fullName, repo.description, repo.language].some(value => value?.toLowerCase().includes(query))
}

function handleEnterKey(event) {
  if (event.key === ENTER_KEY) event.preventDefault()
}

export default function RepoPicker({
  repos,
  loading,
  error,
  selected,
  lockedRepo,
  path,
  selectionError,
  candidates,
  isNoMatch,
  onToggle,
  onPathChange,
  isFocused = false,
}) {
  const [search, setSearch] = useState('')
  const searchRef = useRef(null)
  const headingId = useId()
  const query = search.trim().toLowerCase()
  const visibleRepos = query ? repos.filter(repo => matchesRepo(repo, query)) : repos

  useEffect(() => {
    if (!isFocused) return

    searchRef.current.scrollIntoView({ block: 'center' })
    searchRef.current.focus({ preventScroll: true })
  }, [isFocused])

  return (
    <section className="card repo-picker" aria-labelledby={headingId}>
      <div className="repo-picker__header">
        <h2 id={headingId} className="repo-picker__title">
          Repos to read
        </h2>
        <span className="repo-picker__count">
          {selected.length} of {VIDEO_MAX_REPOS}
        </span>
      </div>

      <div className="repo-picker__fields">
        <label className="repo-picker__field repo-picker__field--search">
          <span className="repo-picker__label">Find a repo</span>
          <input
            ref={searchRef}
            type="search"
            className="input"
            placeholder="Name, language or description"
            value={search}
            onChange={event => setSearch(event.target.value)}
            onKeyDown={handleEnterKey}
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
            onKeyDown={handleEnterKey}
          />
        </label>
      </div>

      {candidates.length > 0 && (
        <RepoQuestion candidates={candidates} selected={selected} error={selectionError} onToggle={onToggle} />
      )}
      {isNoMatch && selected.length === 0 && (
        <p className="note repo-picker__note">None of your repos seems to fit what you wrote. Pick them below.</p>
      )}
      {selectionError && candidates.length === 0 && <p className="repo-picker__error">{selectionError}</p>}

      {selected.length > 0 && (
        <ul className="repo-picker__selected" aria-label="Selected repos">
          {selected.map(fullName => (
            <SelectedRepo key={fullName} fullName={fullName} isLocked={fullName === lockedRepo} onToggle={onToggle} />
          ))}
        </ul>
      )}

      <RepoOptions
        repos={visibleRepos}
        loading={loading}
        error={error}
        selected={selected}
        lockedRepo={lockedRepo}
        onToggle={onToggle}
      />
    </section>
  )
}

function RepoQuestion({ candidates, selected, error, onToggle }) {
  const titleId = useId()
  const isFull = selected.length >= VIDEO_MAX_REPOS

  return (
    <div className="note note--accent repo-picker__question" role="group" aria-labelledby={titleId}>
      <p id={titleId} className="repo-picker__question-title">
        Which of these is it about?
      </p>
      <p className="repo-picker__question-hint">
        What you wrote fits more than one repo. Pick one or more, or others below.
      </p>
      <div className="repo-picker__candidates">
        {candidates.map(fullName => {
          const isSelected = selected.includes(fullName)

          return (
            <button
              key={fullName}
              type="button"
              className="chip chip--pill repo-picker__candidate"
              aria-pressed={isSelected}
              disabled={isFull && !isSelected}
              onClick={() => onToggle(fullName)}
            >
              {fullName}
            </button>
          )
        })}
      </div>
      {error && <p className="repo-picker__error">{error}</p>}
    </div>
  )
}

function SelectedRepo({ fullName, isLocked, onToggle }) {
  if (isLocked) {
    return (
      <li className="chip chip--pill">
        {fullName}
        <span className="repo-picker__locked">{LOCKED_REPO_NOTE}</span>
      </li>
    )
  }

  return (
    <li className="chip chip--pill">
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
  )
}

function RepoOptions({ repos, loading, error, selected, lockedRepo, onToggle }) {
  const isFull = selected.length >= VIDEO_MAX_REPOS

  if (loading) return <p className="repo-picker__status">Loading repos...</p>
  if (error) return <p className="alert alert--error">{error}</p>
  if (repos.length === 0) return <p className="repo-picker__status">No repos match.</p>

  return (
    <ul className="repo-picker__list">
      {repos.map(repo => {
        const isSelected = selected.includes(repo.fullName)
        const isLocked = isSelected && repo.fullName === lockedRepo

        return (
          <li key={repo.fullName} className="repo-picker__item">
            <label className="repo-picker__option">
              <input
                type="checkbox"
                className="repo-picker__checkbox"
                checked={isSelected}
                disabled={isLocked || (isFull && !isSelected)}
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

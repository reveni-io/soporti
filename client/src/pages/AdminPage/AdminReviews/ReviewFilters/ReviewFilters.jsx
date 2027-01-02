import Icon from '../../../../common/Icon/Icon.jsx'
import {
  REVIEWED_PR_SEARCH_MAX_LENGTH,
  REVIEW_SEVERITY_CRITICAL,
  REVIEW_SEVERITY_MAJOR,
} from '../../../../constants.js'
import './ReviewFilters.css'

const SEARCH_ICON_SIZE = 15
const SEVERITY_OPTIONS = [
  { value: '', label: 'Any severity' },
  { value: REVIEW_SEVERITY_CRITICAL, label: 'With critical' },
  { value: REVIEW_SEVERITY_MAJOR, label: 'With major' },
]

export default function ReviewFilters({ search, repo, repos, severity, onSearch, onSelectRepo, onSelectSeverity }) {
  return (
    <div className="review-filters">
      <label className="review-filters__search">
        <Icon name="search" size={SEARCH_ICON_SIZE} className="review-filters__icon" />
        <input
          className="input review-filters__input"
          type="search"
          placeholder="Title or number"
          aria-label="Search pull requests"
          maxLength={REVIEWED_PR_SEARCH_MAX_LENGTH}
          value={search}
          onChange={event => onSearch(event.target.value)}
        />
      </label>
      <select
        className="input input--select review-filters__repo"
        aria-label="Repository"
        value={repo}
        onChange={event => onSelectRepo(event.target.value)}
      >
        <option value="">All repositories</option>
        {repos.map(name => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      <select
        className="input input--select review-filters__severity"
        aria-label="Severity"
        value={severity}
        onChange={event => onSelectSeverity(event.target.value)}
      >
        {SEVERITY_OPTIONS.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

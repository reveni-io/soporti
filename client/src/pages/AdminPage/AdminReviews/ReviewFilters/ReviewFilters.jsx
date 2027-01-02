import Icon from '../../../../common/Icon/Icon.jsx'
import { REVIEWED_PR_SEARCH_MAX_LENGTH } from '../../../../constants.js'
import './ReviewFilters.css'

const SEARCH_ICON_SIZE = 15

export default function ReviewFilters({ search, repo, repos, onSearch, onSelectRepo }) {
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
    </div>
  )
}

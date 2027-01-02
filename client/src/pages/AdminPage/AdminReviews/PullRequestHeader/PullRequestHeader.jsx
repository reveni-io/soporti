import { REVIEWED_PR_STATE_CLOSED, REVIEWED_PR_STATE_MERGED, REVIEWED_PR_STATE_OPEN } from '../../../../constants.js'
import { describeSize } from '../review-page-text.js'
import { pullRequestName, pullRequestUrl } from '../review-text.js'
import './PullRequestHeader.css'

const STATE_BADGES = {
  [REVIEWED_PR_STATE_OPEN]: { className: 'badge badge--success', label: 'Open' },
  [REVIEWED_PR_STATE_MERGED]: { className: 'badge', label: 'Merged' },
  [REVIEWED_PR_STATE_CLOSED]: { className: 'badge', label: 'Closed' },
}

export default function PullRequestHeader({ pullRequest, state, children }) {
  const name = pullRequestName(pullRequest)
  const size = describeSize(pullRequest)
  const badge = STATE_BADGES[state]

  return (
    <header className="pull-request-header">
      <div className="pull-request-header__heading">
        <h1 className="pull-request-header__title">{pullRequest.title ?? name}</h1>
        <p className="pull-request-header__meta">
          {badge && <span className={badge.className}>{badge.label}</span>}
          <span className="pull-request-header__mono">{name}</span>
          {size && <span>{size}</span>}
        </p>
      </div>
      <div className="pull-request-header__actions">
        <a
          className="btn btn--secondary pull-request-header__action"
          href={pullRequestUrl(pullRequest)}
          target="_blank"
          rel="noreferrer"
        >
          Open on GitHub
        </a>
        {children}
      </div>
    </header>
  )
}

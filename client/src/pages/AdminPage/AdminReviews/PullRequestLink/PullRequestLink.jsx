import { Link, generatePath } from 'react-router-dom'
import { ROUTES } from '../../../../router/constants.js'
import { pullRequestUrl } from '../review-text.js'

export default function PullRequestLink({ pullRequest, reviewId, className, children }) {
  if (!reviewId) {
    return (
      <a className={className} href={pullRequestUrl(pullRequest)} target="_blank" rel="noreferrer">
        {children}
      </a>
    )
  }

  return (
    <Link className={className} to={generatePath(ROUTES.ADMIN_REVIEW, { reviewId: String(reviewId) })}>
      {children}
    </Link>
  )
}

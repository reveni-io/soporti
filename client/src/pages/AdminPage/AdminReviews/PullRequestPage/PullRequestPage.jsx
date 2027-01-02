import { useParams } from 'react-router-dom'
import MissingNotice from '../MissingNotice/MissingNotice.jsx'
import PullRequestFindings from '../PullRequestFindings/PullRequestFindings.jsx'
import PullRequestHeader from '../PullRequestHeader/PullRequestHeader.jsx'
import { usePullRequestPage } from '../hooks/usePullRequestPage/usePullRequestPage.js'
import { useSubpageLabel } from '../hooks/useSubpageLabel/useSubpageLabel.js'
import { pullRequestName } from '../review-text.js'
import './PullRequestPage.css'

const NOT_FOUND_LABEL = 'Pull request not found'

function labelOf(data) {
  if (!data) return null

  return data.page ? pullRequestName(data.page.pullRequest) : NOT_FOUND_LABEL
}

export default function PullRequestPage({ token, onLogout, onLabel }) {
  const { owner, repo, prNumber } = useParams()
  const { data, loading, error, now } = usePullRequestPage({ token, owner, repo, prNumber, onLogout })

  useSubpageLabel(labelOf(data), onLabel)

  if (loading) return <p className="admin__muted">Loading...</p>
  if (!data) return <p className="alert alert--error">{error}</p>
  if (!data.page) {
    return (
      <MissingNotice
        title="There is no such pull request"
        text="The link may be wrong. Every pull request Soporti reviewed is in the list."
      />
    )
  }

  const { pullRequest, findings } = data.page

  return (
    <div className="pull-request-page">
      <PullRequestHeader pullRequest={pullRequest} state={pullRequest.state} />
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      {findings.length > 0 && <PullRequestFindings findings={findings} pullRequest={pullRequest} now={now} />}
    </div>
  )
}

import { useParams } from 'react-router-dom'
import ActionNotice from '../ActionNotice/ActionNotice.jsx'
import FindingScreen from '../FindingScreen/FindingScreen.jsx'
import MissingNotice from '../MissingNotice/MissingNotice.jsx'
import PullRequestAbout from '../PullRequestAbout/PullRequestAbout.jsx'
import PullRequestFindings from '../PullRequestFindings/PullRequestFindings.jsx'
import PullRequestHeader from '../PullRequestHeader/PullRequestHeader.jsx'
import PullRequestReviews from '../PullRequestReviews/PullRequestReviews.jsx'
import TextOnlyFindings from '../TextOnlyFindings/TextOnlyFindings.jsx'
import { useOpenedFinding } from '../hooks/useOpenedFinding/useOpenedFinding.js'
import { useReviewActions } from '../hooks/useReviewActions/useReviewActions.js'
import { usePullRequestPage } from '../hooks/usePullRequestPage/usePullRequestPage.js'
import { useSubpageLabel } from '../hooks/useSubpageLabel/useSubpageLabel.js'
import { describeReviewAgain } from '../pull-request-text.js'
import { pullRequestName } from '../review-text.js'
import './PullRequestPage.css'

const NOT_FOUND_LABEL = 'Pull request not found'
const NO_FINDINGS = []

function labelOf(data) {
  if (!data) return null

  return data.page ? pullRequestName(data.page.pullRequest) : NOT_FOUND_LABEL
}

export default function PullRequestPage({ token, onLogout, onLabel }) {
  const { owner, repo, prNumber } = useParams()
  const { data, loading, error, now, reload, recoveredTextFindings } = usePullRequestPage({
    token,
    owner,
    repo,
    prNumber,
    onLogout,
  })
  const actions = useReviewActions({ token, onLogout, reload })
  const { opened, returnId, openFinding, closeFinding, forgetReturn } = useOpenedFinding(
    data?.page?.findings ?? NO_FINDINGS
  )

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

  const { pullRequest, findings, textOnlyFindings, reviews } = data.page
  const reviewAgain = describeReviewAgain(pullRequest, { reviews, queuePlace: data.queuePlace })

  function handleReviewAgain() {
    actions.retry(pullRequest)
  }

  return (
    <div className="pull-request-page">
      {opened && (
        <FindingScreen
          finding={opened.finding}
          position={opened.position}
          total={findings.length}
          pullRequest={pullRequest}
          now={now}
          onBack={closeFinding}
        />
      )}
      <div className="pull-request-page__body" hidden={Boolean(opened)}>
        <div>
          <PullRequestHeader pullRequest={pullRequest} state={pullRequest.state}>
            {reviewAgain && (
              <button
                type="button"
                className="btn btn--primary"
                disabled={actions.isSending || reviewAgain.isBusy}
                onClick={handleReviewAgain}
              >
                {reviewAgain.label}
              </button>
            )}
          </PullRequestHeader>
          <ActionNotice notice={actions.notice} className="pull-request-page__notice" />
        </div>
        {error && (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        )}
        <div className="pull-request-page__columns">
          <div className="pull-request-page__main">
            {findings.length > 0 && (
              <PullRequestFindings
                findings={findings}
                pullRequest={pullRequest}
                now={now}
                returnId={returnId}
                onShowFinding={openFinding}
                onReturned={forgetReturn}
              />
            )}
            <TextOnlyFindings
              findings={textOnlyFindings}
              recoveredCount={recoveredTextFindings}
              hasThreaded={findings.length > 0}
            />
          </div>
          <div className="pull-request-page__side">
            <PullRequestReviews pullRequest={pullRequest} reviews={reviews} now={now} />
            <PullRequestAbout pullRequest={pullRequest} />
          </div>
        </div>
      </div>
    </div>
  )
}

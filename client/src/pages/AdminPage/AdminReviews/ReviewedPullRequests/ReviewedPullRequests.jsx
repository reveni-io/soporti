import SegmentedControl from '../../../../common/SegmentedControl/SegmentedControl.jsx'
import { REVIEWED_PR_TAB_ALL, REVIEWED_PR_TAB_CLOSED, REVIEWED_PR_TAB_OPEN } from '../../../../constants.js'
import PaginatedTable from '../../PaginatedTable/PaginatedTable.jsx'
import PullRequestLink from '../PullRequestLink/PullRequestLink.jsx'
import ReviewFilters from '../ReviewFilters/ReviewFilters.jsx'
import ReviewMark from '../ReviewMark/ReviewMark.jsx'
import { describeOpened, describeRowState, isUnfinished, pullRequestName } from '../review-text.js'
import './ReviewedPullRequests.css'

const HEADERS = ['Pull request', 'Review']
const TABS = [
  { value: REVIEWED_PR_TAB_OPEN, label: 'Open', empty: 'No open pull request has been reviewed.' },
  {
    value: REVIEWED_PR_TAB_CLOSED,
    label: 'Merged and closed',
    empty: 'No reviewed pull request has been merged or closed yet.',
  },
  { value: REVIEWED_PR_TAB_ALL, label: 'All', empty: 'No pull request has been reviewed.' },
]
const NO_MATCH = 'No pull request matches. Try another word or clear the filters.'

export default function ReviewedPullRequests({
  list,
  activity,
  now,
  filters,
  shownTab,
  search,
  isUpdating,
  isFiltered,
  onSelectTab,
  onSearch,
  onSelectRepo,
  onPage,
}) {
  if (!isFiltered && list.counts.all === 0) {
    return (
      <section className="card reviewed-prs__none">
        <h2 className="reviewed-prs__none-title">No reviews yet</h2>
        <p className="reviewed-prs__none-text">
          Request a review from the Soporti user on any pull request, or mention it in a comment.
        </p>
      </section>
    )
  }

  const options = TABS.map(entry => ({ value: entry.value, label: entry.label, count: list.counts[entry.value] }))
  const rows = list.pullRequests.map(pr => {
    return {
      key: pr.id,
      cells: [
        <PullRequestCell key="pr" pr={pr} now={now} />,
        <ReviewCell key="review" pr={pr} activity={activity} now={now} />,
      ],
    }
  })
  const tableClass = isUpdating ? 'card reviewed-prs__table reviewed-prs__table--updating' : 'card reviewed-prs__table'
  const emptyMessage = isFiltered ? NO_MATCH : TABS.find(entry => entry.value === shownTab).empty

  return (
    <section className="reviewed-prs" aria-label="Pull requests">
      <div className="reviewed-prs__toolbar">
        <SegmentedControl label="Which pull requests" options={options} value={filters.tab} onChange={onSelectTab} />
        <ReviewFilters
          search={search}
          repo={filters.repo}
          repos={list.repos}
          onSearch={onSearch}
          onSelectRepo={onSelectRepo}
        />
      </div>
      <div className={tableClass} aria-busy={isUpdating}>
        <PaginatedTable
          headers={HEADERS}
          rows={rows}
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
          onPage={onPage}
          empty={emptyMessage}
          isBusy={isUpdating}
        />
      </div>
    </section>
  )
}

function PullRequestCell({ pr, now }) {
  const opened = describeOpened(pr, now)
  const liveReviewId = pr.review && isUnfinished(pr.review) ? pr.review.id : null

  return (
    <div className="reviewed-prs__cell">
      <PullRequestLink className="reviewed-prs__title" pullRequest={pr} reviewId={liveReviewId}>
        {pr.title || pullRequestName(pr)}
      </PullRequestLink>
      <span className="reviewed-prs__muted reviewed-prs__line">
        <span className="reviewed-prs__mono">{pullRequestName(pr)}</span>
        {opened && <span>{opened}</span>}
      </span>
    </div>
  )
}

function ReviewCell({ pr, activity, now }) {
  const state = describeRowState(pr, { running: activity.running, waiting: activity.waiting, now })

  return (
    <div className="reviewed-prs__cell">
      <span className="reviewed-prs__state">
        <ReviewMark look={state.look} />
        <span>{state.label}</span>
      </span>
      {state.detail && <span className="reviewed-prs__muted">{state.detail}</span>}
      {state.note && (
        <span className={state.isWarning ? 'reviewed-prs__warning' : 'reviewed-prs__muted'}>{state.note}</span>
      )}
    </div>
  )
}

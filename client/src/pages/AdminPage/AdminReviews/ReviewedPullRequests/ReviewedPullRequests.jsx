import { Link } from 'react-router-dom'
import SegmentedControl from '../../../../common/SegmentedControl/SegmentedControl.jsx'
import {
  REVIEWED_PR_TAB_ALL,
  REVIEWED_PR_TAB_ATTENTION,
  REVIEWED_PR_TAB_CLOSED,
  REVIEWED_PR_TAB_OPEN,
  REVIEW_ANSWER_STATES,
  REVIEW_STATUS_FAILED,
} from '../../../../constants.js'
import PaginatedTable from '../../PaginatedTable/PaginatedTable.jsx'
import AnswerBar from '../AnswerBar/AnswerBar.jsx'
import AnswerMark from '../AnswerMark/AnswerMark.jsx'
import AttentionNotice from '../AttentionNotice/AttentionNotice.jsx'
import ReviewFilters from '../ReviewFilters/ReviewFilters.jsx'
import ReviewMark from '../ReviewMark/ReviewMark.jsx'
import SeverityBadge from '../SeverityBadge/SeverityBadge.jsx'
import {
  ANSWER_LABELS,
  countAnswers,
  describeAnswered,
  describeSeverityCounts,
  hasNoFindings,
} from '../finding-text.js'
import { isFailureNotice } from '../attention-text.js'
import { useNarrowScreen } from '../hooks/useNarrowScreen/useNarrowScreen.js'
import {
  describeOpened,
  describeRowState,
  isPullRequestClosed,
  pullRequestName,
  pullRequestPath,
} from '../review-text.js'
import './ReviewedPullRequests.css'

const HEADERS = ['Pull request', 'Review', 'Findings', 'Answers']
const TABS = [
  { value: REVIEWED_PR_TAB_OPEN, label: 'Open', empty: 'No open pull request has been reviewed.' },
  {
    value: REVIEWED_PR_TAB_ATTENTION,
    label: 'Needs attention',
    empty: (
      <>
        <strong>All answered.</strong> No finding has waited more than a day, and no review has failed.
      </>
    ),
    isAlert: true,
  },
  {
    value: REVIEWED_PR_TAB_CLOSED,
    label: 'Merged and closed',
    empty: 'No reviewed pull request has been merged or closed yet.',
  },
  { value: REVIEWED_PR_TAB_ALL, label: 'All', empty: 'No pull request has been reviewed.' },
]
const NO_MATCH = 'No pull request matches. Try another word or clear the filters.'
const TABS_LABEL = 'Which pull requests'

export default function ReviewedPullRequests({
  list,
  activity,
  now,
  filters,
  shownTab,
  search,
  isUpdating,
  isFiltered,
  isSending,
  onRetry,
  onDismiss,
  onSelectTab,
  onSearch,
  onSelectRepo,
  onSelectSeverity,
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

  const options = TABS.map(entry => {
    const count = list.counts[entry.value]

    return { value: entry.value, label: entry.label, count, isAlert: Boolean(entry.isAlert && count > 0) }
  })
  const rows = list.pullRequests.map(pr => {
    return {
      key: pr.id,
      cells: [
        <PullRequestCell key="pr" pr={pr} now={now} isSending={isSending} onRetry={onRetry} onDismiss={onDismiss} />,
        <ReviewCell key="review" pr={pr} activity={activity} now={now} isSending={isSending} onRetry={onRetry} />,
        <FindingsCell key="findings" pr={pr} />,
        <AnswersCell key="answers" pr={pr} />,
      ],
    }
  })
  const tableClass = isUpdating ? 'card reviewed-prs__table reviewed-prs__table--updating' : 'card reviewed-prs__table'
  const emptyMessage = isFiltered ? NO_MATCH : TABS.find(entry => entry.value === shownTab).empty

  return (
    <section className="reviewed-prs" aria-label="Pull requests">
      <div className="reviewed-prs__toolbar">
        <TabPicker options={options} value={filters.tab} onChange={onSelectTab} />
        <ReviewFilters
          search={search}
          repo={filters.repo}
          repos={list.repos}
          severity={filters.severity}
          onSearch={onSearch}
          onSelectRepo={onSelectRepo}
          onSelectSeverity={onSelectSeverity}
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
      {list.total > 0 && <AnswerKey />}
    </section>
  )
}

function TabPicker({ options, value, onChange }) {
  const { isNarrowScreen } = useNarrowScreen()

  if (!isNarrowScreen)
    return <SegmentedControl label={TABS_LABEL} options={options} value={value} onChange={onChange} />

  return (
    <select
      className="input input--select reviewed-prs__tabs"
      aria-label={TABS_LABEL}
      value={value}
      onChange={event => onChange(event.target.value)}
    >
      {options.map(option => (
        <option key={option.value} value={option.value}>
          {`${option.label}, ${option.count}`}
        </option>
      ))}
    </select>
  )
}

function AnswerKey() {
  return (
    <ul className="reviewed-prs__key" aria-label="What the colors of the answers mean">
      {REVIEW_ANSWER_STATES.map(state => (
        <li key={state} className="reviewed-prs__key-item">
          <AnswerMark state={state} />
          {ANSWER_LABELS[state]}
        </li>
      ))}
    </ul>
  )
}

function PullRequestCell({ pr, now, isSending, onRetry, onDismiss }) {
  const opened = describeOpened(pr, now)

  return (
    <div className="reviewed-prs__cell">
      <Link className="reviewed-prs__title" to={pullRequestPath(pr)}>
        {pr.title || pullRequestName(pr)}
      </Link>
      <span className="reviewed-prs__muted reviewed-prs__line">
        <span className="reviewed-prs__mono">{pullRequestName(pr)}</span>
        {opened && <span>{opened}</span>}
      </span>
      {pr.attention && (
        <AttentionNotice pr={pr} now={now} isSending={isSending} onRetry={onRetry} onDismiss={onDismiss} />
      )}
    </div>
  )
}

function noteClassOf(state) {
  return state.isWarning ? 'reviewed-prs__warning reviewed-prs__line' : 'reviewed-prs__muted reviewed-prs__line'
}

function ReviewCell({ pr, activity, now, isSending, onRetry }) {
  const state = describeRowState(pr, { running: activity.running, waiting: activity.waiting, now })
  const canRetry = pr.review.status === REVIEW_STATUS_FAILED && !isPullRequestClosed(pr)
  const hasNote = Boolean(state.note) && !isFailureNotice(pr.attention)

  return (
    <div className="reviewed-prs__cell">
      <span className="reviewed-prs__state">
        <ReviewMark look={state.look} />
        <span>{state.label}</span>
      </span>
      {state.detail && <span className="reviewed-prs__muted">{state.detail}</span>}
      {hasNote && (
        <span className={noteClassOf(state)}>
          {state.note}
          {canRetry && (
            <button
              type="button"
              className="text-btn"
              aria-label={`Try ${pullRequestName(pr)} again`}
              disabled={isSending}
              onClick={() => onRetry(pr)}
            >
              Try again
            </button>
          )}
        </span>
      )}
    </div>
  )
}

function FindingsCell({ pr }) {
  const badges = describeSeverityCounts(pr.findings.bySeverity)

  if (hasNoFindings(pr)) return <span className="reviewed-prs__muted reviewed-prs__no-findings">None</span>
  if (badges.length === 0) return null

  return (
    <span className="reviewed-prs__badges">
      {badges.map(badge => (
        <SeverityBadge key={badge.severity} severity={badge.severity}>
          {badge.text}
        </SeverityBadge>
      ))}
    </span>
  )
}

function AnswersCell({ pr }) {
  const { byAnswer } = pr.findings

  if (countAnswers(byAnswer) === 0) return null

  return (
    <div className="reviewed-prs__cell">
      <span className="reviewed-prs__answered">{describeAnswered(byAnswer)}</span>
      <AnswerBar byAnswer={byAnswer} />
    </div>
  )
}

import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ROUTES } from '../../../router/constants.js'
import ReviewActivity from './ReviewActivity/ReviewActivity.jsx'
import ReviewedPullRequests from './ReviewedPullRequests/ReviewedPullRequests.jsx'
import { useReviewActions } from './hooks/useReviewActions/useReviewActions.js'
import { useReviewList } from './hooks/useReviewList/useReviewList.js'
import { useServerClock } from './hooks/useServerClock/useServerClock.js'
import './AdminReviews.css'

export default function AdminReviews({ token, onLogout, onAttentionCount }) {
  const {
    data,
    loading,
    error,
    filters,
    search,
    setSearch,
    selectTab,
    selectRepo,
    selectSeverity,
    setPage,
    isUpdating,
    isFiltered,
    hasActivity,
    reload,
  } = useReviewList({ token, onLogout })
  const actions = useReviewActions({ token, onLogout, reload })
  const { now } = useServerClock(data?.clockOffsetMs ?? 0, { isLive: hasActivity })
  const attentionCount = data?.list.counts.attention

  useEffect(() => {
    if (attentionCount !== undefined) onAttentionCount?.(attentionCount)
  }, [attentionCount, onAttentionCount])

  if (loading) return <p className="admin__muted">Loading...</p>
  if (!data) return <p className="alert alert--error">{error}</p>

  const { activity, list } = data

  return (
    <div className="admin-reviews">
      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      {!activity.webhookConfigured && <WebhookMissing />}
      {(activity.webhookConfigured || hasActivity || actions.notice) && (
        <ReviewActivity
          activity={activity}
          now={now}
          notice={actions.notice}
          isSending={actions.isSending}
          onCancel={actions.cancel}
          onMoveUp={actions.moveUp}
        />
      )}
      <ReviewedPullRequests
        list={list}
        activity={activity}
        now={now}
        filters={filters}
        shownTab={data.filters.tab}
        search={search}
        isUpdating={isUpdating}
        isFiltered={isFiltered}
        isSending={actions.isSending}
        onRetry={actions.retry}
        onDismiss={actions.dismiss}
        onSelectTab={selectTab}
        onSearch={setSearch}
        onSelectRepo={selectRepo}
        onSelectSeverity={selectSeverity}
        onPage={setPage}
      />
    </div>
  )
}

function WebhookMissing() {
  return (
    <section className="card admin-reviews__notice">
      <h2 className="admin-reviews__notice-title">Reviews are off</h2>
      <p className="admin-reviews__muted">
        Soporti hears about pull requests through a GitHub webhook, and there is no secret for it yet.
      </p>
      <Link className="btn btn--primary admin-reviews__notice-action" to={ROUTES.ADMIN_GITHUB}>
        Set up GitHub
      </Link>
    </section>
  )
}

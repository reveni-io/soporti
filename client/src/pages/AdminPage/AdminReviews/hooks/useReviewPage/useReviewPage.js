import { useCallback } from 'react'
import { REVIEW_POLL_INTERVAL_MS } from '../../../../../constants.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'
import { getReview } from '../../../../../services/services.js'
import { fetchWithActivity } from '../../fetch-with-activity.js'
import { isUnfinished } from '../../review-text.js'
import { useRetryAfterFailedLoad } from '../useRetryAfterFailedLoad/useRetryAfterFailedLoad.js'

const MISSING_STATUSES = [400, 404]

async function findReview(token, reviewId) {
  try {
    const { review } = await getReview(token, reviewId)

    return review
  } catch (err) {
    if (MISSING_STATUSES.includes(err.status)) return null

    throw err
  }
}

function isLive(screen) {
  return Boolean(screen.review) && isUnfinished(screen.review)
}

export function useReviewPage({ token, reviewId, onLogout }) {
  const fetchScreen = useCallback(
    async authToken => {
      const screen = await fetchWithActivity(authToken, () => findReview(authToken, reviewId))

      return { review: screen.main, activity: screen.activity, clockOffsetMs: screen.clockOffsetMs }
    },
    [reviewId]
  )

  const { data, loading, error, reload } = usePolledResource(fetchScreen, {
    token,
    intervalMs: REVIEW_POLL_INTERVAL_MS,
    shouldPoll: isLive,
    onLogout,
  })

  useRetryAfterFailedLoad({ hasData: Boolean(data), error, reload, intervalMs: REVIEW_POLL_INTERVAL_MS })

  return { data, loading, error, isLive: Boolean(data) && isLive(data) }
}

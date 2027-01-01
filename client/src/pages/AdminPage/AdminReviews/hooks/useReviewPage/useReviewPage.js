import { useCallback } from 'react'
import { REVIEW_POLL_INTERVAL_MS } from '../../../../../constants.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'
import { getReview, getReviewActivity } from '../../../../../services/services.js'
import { isUnfinished } from '../../review-text.js'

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
      const [review, activity] = await Promise.all([findReview(authToken, reviewId), getReviewActivity(authToken)])

      return { review, activity, clockOffsetMs: Date.parse(activity.now) - Date.now() }
    },
    [reviewId]
  )

  const { data, loading, error } = usePolledResource(fetchScreen, {
    token,
    intervalMs: REVIEW_POLL_INTERVAL_MS,
    shouldPoll: isLive,
    onLogout,
  })

  return { data, loading, error, isLive: Boolean(data) && isLive(data) }
}

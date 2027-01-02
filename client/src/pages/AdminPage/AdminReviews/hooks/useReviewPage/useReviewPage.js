import { useCallback } from 'react'
import { getReview } from '../../../../../services/services.js'
import { fetchWithActivity } from '../../fetch-with-activity.js'
import { nullWhenMissing } from '../../missing.js'
import { isUnfinished } from '../../review-text.js'
import { usePolledPage } from '../usePolledPage/usePolledPage.js'

async function findReview(token, reviewId) {
  const found = await nullWhenMissing(() => getReview(token, reviewId))

  return found?.review ?? null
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

  return usePolledPage(fetchScreen, { token, onLogout, isLive })
}

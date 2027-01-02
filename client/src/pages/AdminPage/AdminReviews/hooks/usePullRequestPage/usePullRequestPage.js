import { useCallback } from 'react'
import { getReviewedPullRequest } from '../../../../../services/services.js'
import { nullWhenMissing } from '../../missing.js'
import { countRecoveredTextFindings } from '../../pull-request-text.js'
import { isUnfinished } from '../../review-text.js'
import { usePolledPage } from '../usePolledPage/usePolledPage.js'

function isLive(screen) {
  return Boolean(screen.page) && screen.page.reviews.some(isUnfinished)
}

function clockOffsetOf(page) {
  return page ? Date.parse(page.now) - Date.now() : 0
}

export function usePullRequestPage({ token, owner, repo, prNumber, onLogout }) {
  const fetchScreen = useCallback(
    async authToken => {
      const page = await nullWhenMissing(() => getReviewedPullRequest(authToken, { owner, repo, prNumber }))

      return { page, clockOffsetMs: clockOffsetOf(page) }
    },
    [owner, repo, prNumber]
  )

  const screen = usePolledPage(fetchScreen, { token, onLogout, isLive })
  const reviews = screen.data?.page?.reviews ?? []

  return { ...screen, recoveredTextFindings: countRecoveredTextFindings(reviews) }
}

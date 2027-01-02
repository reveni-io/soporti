import { useCallback } from 'react'
import { REVIEW_STATUS_QUEUED } from '../../../../../constants.js'
import { getReviewActivity, getReviewedPullRequest, isUnauthorized } from '../../../../../services/services.js'
import { nullWhenMissing } from '../../missing.js'
import { countRecoveredTextFindings } from '../../pull-request-text.js'
import { isQuestion, isUnfinished } from '../../review-text.js'
import { usePolledPage } from '../usePolledPage/usePolledPage.js'

function isLive(screen) {
  return Boolean(screen.page) && screen.page.reviews.some(isUnfinished)
}

function isQueued(review) {
  return review.status === REVIEW_STATUS_QUEUED
}

function isReviewOf(pullRequest) {
  return job => {
    return !isQuestion(job) && job.repoFullName === pullRequest.repoFullName && job.prNumber === pullRequest.prNumber
  }
}

async function findQueuePlace(authToken, page) {
  if (!page?.reviews.some(isQueued)) return null

  try {
    const activity = await getReviewActivity(authToken)

    return activity.waiting.find(isReviewOf(page.pullRequest))?.position ?? null
  } catch (err) {
    if (isUnauthorized(err)) throw err

    return null
  }
}

function clockOffsetOf(page) {
  return page ? Date.parse(page.now) - Date.now() : 0
}

export function usePullRequestPage({ token, owner, repo, prNumber, onLogout }) {
  const fetchScreen = useCallback(
    async authToken => {
      const page = await nullWhenMissing(() => getReviewedPullRequest(authToken, { owner, repo, prNumber }))
      const queuePlace = await findQueuePlace(authToken, page)

      return { page, queuePlace, clockOffsetMs: clockOffsetOf(page) }
    },
    [owner, repo, prNumber]
  )

  const screen = usePolledPage(fetchScreen, { token, onLogout, isLive })
  const reviews = screen.data?.page?.reviews ?? []

  return { ...screen, recoveredTextFindings: countRecoveredTextFindings(reviews) }
}

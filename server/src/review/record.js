import { updateRunningReview } from '../db/pr-reviews.js'
import {
  REVIEW_FAILURE_OTHER,
  REVIEW_STATUS_CANCELLED,
  REVIEW_STATUS_DONE,
  REVIEW_STATUS_FAILED,
} from '../constants.js'

export function createReviewRecord(review, { logger = console } = {}) {
  async function finish(fields) {
    if (!review) return

    try {
      await updateRunningReview(review, { ...fields, finishedAt: new Date() })
    } catch (err) {
      logger.error(`[review] Failed to save how review ${review.id} ended:`, err)
    }
  }

  function done(result) {
    return finish({ ...result, status: REVIEW_STATUS_DONE })
  }

  function fail() {
    return finish({ status: REVIEW_STATUS_FAILED, reason: REVIEW_FAILURE_OTHER })
  }

  function cancel(reason) {
    return finish({ status: REVIEW_STATUS_CANCELLED, reason })
  }

  return { done, fail, cancel }
}

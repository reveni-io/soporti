import { compareCommits } from '../github/client.js'
import { findLastReviewedSha, saveCommitsSinceReview, updateStoredPullRequest } from '../db/pr-reviews.js'
import { dropWaitingReviewJobs } from '../db/review-jobs.js'

const CLOSED_ACTION = 'closed'
const PUSH_ACTION = 'synchronize'

async function countCommitsSinceReview(pullRequestId, { repoFullName, pr }) {
  const reviewedSha = await findLastReviewedSha(pullRequestId)
  if (!reviewedSha) return

  const comparison = await compareCommits(repoFullName, reviewedSha, pr.head.sha)
  await saveCommitsSinceReview(pullRequestId, comparison)
}

export async function recordPullRequestChange(change, { logger = console } = {}) {
  const { action, repoFullName, pr } = change
  const subject = `${repoFullName}#${pr.number}`

  try {
    const pullRequestId = await updateStoredPullRequest(repoFullName, pr)
    if (!pullRequestId) return

    if (action === CLOSED_ACTION) await dropWaitingReviewJobs(subject)
    if (action === PUSH_ACTION) await countCommitsSinceReview(pullRequestId, change)
  } catch (err) {
    logger.error(`[review] Failed to save the ${action} change of ${subject}:`, err)
  }
}

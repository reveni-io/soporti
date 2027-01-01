import { compareCommits } from '../github/client.js'
import { findLastReviewedSha, saveCommitsSinceReview, updateStoredPullRequest } from '../db/pr-reviews.js'
import { dropWaitingReviewJobs } from '../db/review-jobs.js'
import { PR_ACTION_CLOSED, PR_ACTION_SYNCHRONIZE } from '../constants.js'

export async function countCommitsSince(repoFullName, { pullRequestId, reviewedSha, headSha }) {
  const comparison = await compareCommits(repoFullName, reviewedSha, headSha)

  await saveCommitsSinceReview({ pullRequestId, headSha }, comparison)
}

async function countCommitsSinceReview(pullRequestId, { repoFullName, pr }) {
  const reviewedSha = await findLastReviewedSha(pullRequestId)

  if (!reviewedSha) return

  await countCommitsSince(repoFullName, { pullRequestId, reviewedSha, headSha: pr.head.sha })
}

export async function recordPullRequestChange(change, { logger = console } = {}) {
  const { action, repoFullName, pr } = change
  const subject = `${repoFullName}#${pr.number}`

  try {
    const pullRequestId = await updateStoredPullRequest(repoFullName, pr)

    if (!pullRequestId) return

    if (action === PR_ACTION_CLOSED) await dropWaitingReviewJobs(subject)
    if (action === PR_ACTION_SYNCHRONIZE) await countCommitsSinceReview(pullRequestId, change)
  } catch (err) {
    logger.error(`[review] Failed to save the ${action} change of ${subject}:`, err)
  }
}

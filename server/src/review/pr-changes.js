import { compareCommits } from '../github/client.js'
import { findLastReviewedSha, saveCommitsSinceReview, updateStoredPullRequest } from '../db/pr-reviews.js'
import { dropWaitingReviewJobs } from '../db/review-jobs.js'
import { PR_ACTION_CLOSED, PR_ACTION_SYNCHRONIZE, PR_STATE_OPEN } from '../constants.js'

export async function countCommitsSince(repoFullName, { pullRequestId, reviewedSha, headSha }) {
  const comparison = await compareCommits(repoFullName, reviewedSha, headSha)

  await saveCommitsSinceReview({ pullRequestId, reviewedSha, headSha }, comparison)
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
    const stored = await updateStoredPullRequest(repoFullName, pr)

    if (!stored) return

    if (action === PR_ACTION_CLOSED && stored.state !== PR_STATE_OPEN) await dropWaitingReviewJobs(subject)
    if (action === PR_ACTION_SYNCHRONIZE) await countCommitsSinceReview(stored.id, change)
  } catch (err) {
    logger.error('[review] Failed to save the %s change of %s:', action, subject, err)
  }
}

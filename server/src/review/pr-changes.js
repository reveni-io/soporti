import { compareCommits } from '../github/client.js'
import { findLastReviewedSha, saveCommitsSinceReview, updateStoredPullRequest } from '../db/pr-reviews.js'
import { dropWaitingReviewJobs } from '../db/review-jobs.js'
import { readFindingThreads } from './thread-reading.js'
import { PR_ACTION_CLOSED, PR_ACTION_SYNCHRONIZE, PR_STATE_OPEN } from '../constants.js'

export async function countCommitsSince(repoFullName, { pullRequestId, reviewedSha, headSha }) {
  const comparison = await compareCommits(repoFullName, reviewedSha, headSha)

  await saveCommitsSinceReview({ pullRequestId, reviewedSha, headSha }, comparison)
}

export async function countCommitsSinceReview(pullRequestId, { repoFullName, pr }) {
  const reviewedSha = await findLastReviewedSha(pullRequestId)

  if (!reviewedSha) return

  await countCommitsSince(repoFullName, { pullRequestId, reviewedSha, headSha: pr.head.sha })
}

function readLastThreads(pull, { reviewerLogin, logger }) {
  if (!reviewerLogin) return

  readFindingThreads(pull, { reviewerLogin }).catch(err => {
    logger.warn(
      `[review] Could not read the threads of the closed ${pull.repoFullName}#${pull.prNumber} (${err.message}); the next thread watch reads them`
    )
  })
}

async function recordClose(stored, { repoFullName, pr }, { reviewerLogin, logger }) {
  await dropWaitingReviewJobs(`${repoFullName}#${pr.number}`)

  readLastThreads({ id: stored.id, repoFullName, prNumber: pr.number }, { reviewerLogin, logger })
}

export async function recordPullRequestChange(change, { logger = console, reviewerLogin = null } = {}) {
  const { action, repoFullName, pr } = change
  const subject = `${repoFullName}#${pr.number}`

  try {
    const stored = await updateStoredPullRequest(repoFullName, pr)

    if (!stored) return

    if (action === PR_ACTION_CLOSED && stored.state !== PR_STATE_OPEN) {
      await recordClose(stored, change, { reviewerLogin, logger })
    }
    if (action === PR_ACTION_SYNCHRONIZE) await countCommitsSinceReview(stored.id, change)
  } catch (err) {
    logger.error('[review] Failed to save the %s change of %s:', action, subject, err)
  }
}

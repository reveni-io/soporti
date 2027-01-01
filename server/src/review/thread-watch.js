import { listWatchedPullRequests } from '../db/pr-review-threads.js'
import { readFindingThreads } from './thread-reading.js'
import { readUnreadReplies } from './reply-reading.js'

const WATCH_INTERVAL_MS = 10 * 60 * 1000

let intervalHandle = null
let isWatching = false

async function readPullRequestThreads(pull, { reviewerLogin, logger }) {
  try {
    await readFindingThreads(pull, { reviewerLogin })
  } catch (err) {
    logger.error(`[review] Could not read the threads of ${pull.repoFullName}#${pull.prNumber}:`, err)
  }
}

async function readWatchedPullRequests({ loadReviewerLogin, logger }) {
  const pullRequests = await listWatchedPullRequests()

  if (pullRequests.length === 0) return

  const reviewerLogin = await loadReviewerLogin()

  if (!reviewerLogin) {
    logger.warn('[review] Reviewer login unknown; reading the finding threads on the next round')
    return
  }

  for (const pull of pullRequests) await readPullRequestThreads(pull, { reviewerLogin, logger })
}

async function readThreadsOnce({ loadReviewerLogin, logger }) {
  if (isWatching) return

  isWatching = true
  try {
    await readWatchedPullRequests({ loadReviewerLogin, logger })
  } catch (err) {
    logger.error('[review] Failed to watch the finding threads:', err)
  } finally {
    isWatching = false
  }
}

export async function watchFindingThreads({ loadReviewerLogin, logger = console }) {
  await readThreadsOnce({ loadReviewerLogin, logger })
  await readUnreadReplies({ logger })
}

export function startThreadWatch(options) {
  if (intervalHandle) return

  intervalHandle = setInterval(() => watchFindingThreads(options), WATCH_INTERVAL_MS)
  intervalHandle.unref?.()
  watchFindingThreads(options)
}

export function stopThreadWatch() {
  if (!intervalHandle) return

  clearInterval(intervalHandle)
  intervalHandle = null
}

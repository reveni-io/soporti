import { listPullRequestReviews, listReviewThreads, listIssueComments, compareCommits } from '../github/client.js'
import { isSameLogin, shortSha } from '../github/sanitize.js'
import { COMPARE_ANCESTOR_STATUSES } from '../constants.js'

const MAX_OWN_REVIEWS = 3
const MAX_HUMAN_REVIEWS = 10
const MAX_THREADS = 40
const MAX_THREAD_COMMENTS = 10
const MAX_CONVERSATION_COMMENTS = 20
const MAX_REVIEW_BODY_CHARS = 3000
const MAX_COMMENT_CHARS = 1000
const THREAD_REF_PREFIX = 'T'

export async function loadReviewHistory(
  { repoFullName, prNumber, headSha, reviewerLogin, files },
  { logger = console }
) {
  const subject = `${repoFullName}#${prNumber}`

  if (!reviewerLogin) {
    logger.warn(`[review] Reviewer login unknown for ${subject}; reviewing without the PR history`)
    return null
  }

  try {
    const readAt = new Date()
    const [reviews, { threads }, comments] = await Promise.all([
      listPullRequestReviews(repoFullName, prNumber),
      listReviewThreads(repoFullName, prNumber),
      listIssueComments(repoFullName, prNumber),
    ])

    const history = buildHistory({ reviews, threads, comments, reviewerLogin })
    const changes = history.lastReviewedSha
      ? await loadChangesSince({ repoFullName, baseSha: history.lastReviewedSha, headSha, files }, logger)
      : null

    return { ...history, changes, reading: { readAt, threads } }
  } catch (err) {
    logger.warn(`[review] Could not load the review history of ${subject} (${err.message}); reviewing it from scratch`)
    return null
  }
}

function buildHistory({ reviews, threads, comments, reviewerLogin }) {
  const isOwn = login => isSameLogin(login, reviewerLogin)
  const submitted = reviews.filter(review => review.state !== 'PENDING')
  const ownReviews = submitted.filter(review => isOwn(review.user?.login))
  const startedThreads = threads.filter(thread => thread.comments.length > 0)
  const ownThreads = withRefs(latestThreads(startedThreads.filter(thread => isOwn(thread.comments[0].author))))

  return {
    lastReviewedSha: ownReviews.at(-1)?.commit_id ?? null,
    ownReviews: withBody(
      ownReviews
        .slice(-MAX_OWN_REVIEWS)
        .map(review => ({ commitId: review.commit_id, body: truncate(review.body, MAX_REVIEW_BODY_CHARS) }))
    ),
    ownThreads: ownThreads.map(trimThread),
    openThreads: ownThreads.filter(thread => thread.ref).map(toOpenThread),
    unresolvedThreads: startedThreads.filter(thread => !thread.isResolved).length,
    humanReviews: withBody(
      submitted
        .filter(review => !isOwn(review.user?.login))
        .map(review => ({
          author: review.user?.login ?? '',
          state: review.state,
          body: truncate(review.body, MAX_REVIEW_BODY_CHARS),
        }))
    ).slice(-MAX_HUMAN_REVIEWS),
    humanThreads: latestThreads(startedThreads.filter(thread => !isOwn(thread.comments[0].author))).map(trimThread),
    conversation: withBody(
      comments
        .filter(comment => !isOwn(comment.user?.login))
        .map(comment => ({ author: comment.user?.login ?? '', body: truncate(comment.body, MAX_COMMENT_CHARS) }))
    ).slice(-MAX_CONVERSATION_COMMENTS),
  }
}

async function loadChangesSince({ repoFullName, baseSha, headSha, files }, logger) {
  try {
    const comparison = await compareCommits(repoFullName, baseSha, headSha)
    if (!COMPARE_ANCESTOR_STATUSES.has(comparison.status)) return { status: 'diverged' }

    const prFilenames = new Set(files.map(file => file.filename))
    const changed = comparison.files.filter(file => prFilenames.has(file.filename))

    return { status: 'incremental', files: changed }
  } catch (err) {
    logger.warn(`[review] Could not compare ${shortSha(baseSha)}...${shortSha(headSha)} (${err.message})`)
    return { status: 'unavailable' }
  }
}

function latestThreads(threads) {
  return threads.slice(-MAX_THREADS)
}

function withRefs(threads) {
  let nextRef = 1

  return threads.map(thread => (thread.isResolved ? thread : { ...thread, ref: `${THREAD_REF_PREFIX}${nextRef++}` }))
}

function trimThread(thread) {
  const [root, ...replies] = thread.comments
  const kept = thread.isResolved ? [root] : [root, ...replies.slice(-(MAX_THREAD_COMMENTS - 1))]

  return {
    ...thread,
    comments: kept.map(comment => ({ ...comment, body: truncate(comment.body, MAX_COMMENT_CHARS) })),
  }
}

function toOpenThread({ ref, id, comments: [root] }) {
  return { ref, id, commentId: root.databaseId, body: root.body }
}

function withBody(entries) {
  return entries.filter(entry => entry.body)
}

function truncate(text, limit) {
  const value = String(text ?? '').trim()
  return value.length > limit ? `${value.slice(0, limit)}…` : value
}

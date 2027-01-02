import { listIssueComments, listPullRequestReviews, listReviewComments, listReviewThreads } from '../github/client.js'
import { isSameLogin, shortSha } from '../github/sanitize.js'
import { updateStoredPullRequest } from '../db/pr-reviews.js'
import { saveRecoveredPullRequest } from '../db/recovered-reviews.js'
import { readPublishedFinding, readPublishedReview, readPublishedWalkthrough } from './published-review.js'
import { countCommitsSinceReview } from './pr-changes.js'
import { saveFindingThreads } from './thread-reading.js'
import { REVIEW_WALKTHROUGH_MARKER } from '../constants.js'

const PENDING_REVIEW_STATE = 'PENDING'

function readOwnReviews(reviews, reviewerLogin) {
  return reviews
    .filter(review => review.state !== PENDING_REVIEW_STATE && isSameLogin(review.user?.login, reviewerLogin))
    .map(review => ({ review, read: readPublishedReview(review.body) }))
    .filter(entry => entry.read)
}

function isWithin({ review }, { since, until }) {
  const publishedAt = new Date(review.submitted_at)

  return publishedAt >= since && publishedAt <= until
}

function isFindingComment(comment, review, reviewerLogin) {
  if (comment.pull_request_review_id !== review.id || comment.in_reply_to_id) return false

  return isSameLogin(comment.user?.login, reviewerLogin)
}

function describeReview({ review, read }, comments, reviewerLogin) {
  const readings = comments
    .filter(comment => isFindingComment(comment, review, reviewerLogin))
    .map(comment => ({ id: String(comment.id), read: readPublishedFinding(comment.body, comment.path) }))

  return {
    githubReviewId: String(review.id),
    reviewUrl: review.html_url ?? null,
    publishedAt: new Date(review.submitted_at),
    headSha: review.commit_id ?? null,
    ...read.value,
    summary: null,
    risk: null,
    effort: null,
    findings: readings
      .filter(reading => reading.read?.value)
      .map(({ id, read }) => ({ ...read.value, githubCommentId: id })),
    skippedFindings: readings.filter(reading => reading.read?.error).length,
  }
}

async function readWalkthrough({ repoFullName, prNumber }, { reviewerLogin, logger }) {
  const comments = await listIssueComments(repoFullName, prNumber)
  const walkthrough = comments.find(comment => {
    return isSameLogin(comment.user?.login, reviewerLogin) && comment.body?.includes(REVIEW_WALKTHROUGH_MARKER)
  })
  const read = walkthrough ? readPublishedWalkthrough(walkthrough.body) : null

  if (read?.error) logger.error(`[review] Could not read the walkthrough of ${repoFullName}#${prNumber}: ${read.error}`)

  return read?.value ?? null
}

async function addWalkthrough(target, recovered, { lastOwn, reviewerLogin, logger }) {
  const last = recovered.find(review => review.githubReviewId === String(lastOwn.review.id))

  if (!last) return

  const walkthrough = await readWalkthrough(target, { reviewerLogin, logger })

  if (walkthrough?.commit !== shortSha(last.headSha)) return

  Object.assign(last, { summary: walkthrough.summary, risk: walkthrough.risk, effort: walkthrough.effort })
}

async function readThreads(pullRequestId, { repoFullName, prNumber }, reviewerLogin) {
  const readAt = new Date()
  const { threads } = await listReviewThreads(repoFullName, prNumber)

  await saveFindingThreads(pullRequestId, { readAt, threads }, { reviewerLogin })
}

async function countNewCommits(pullRequestId, { repoFullName, pullRequest }, logger) {
  try {
    await countCommitsSinceReview(pullRequestId, { repoFullName, pr: pullRequest })
  } catch (err) {
    logger.error(
      `[review] Could not count the commits since the last review of ${repoFullName}#${pullRequest.number}:`,
      err
    )
  }
}

function describeCounts(recovered, skippedReviews) {
  return {
    deferred: false,
    reviews: 0,
    completed: 0,
    findings: 0,
    skippedReviews,
    skippedFindings: recovered.reduce((total, review) => total + review.skippedFindings, 0),
  }
}

export async function recoverPullRequest(
  { repoFullName, pullRequest },
  { reviewerLogin, since, until, logger = console }
) {
  const target = { repoFullName, prNumber: pullRequest.number }
  const own = readOwnReviews(await listPullRequestReviews(repoFullName, target.prNumber), reviewerLogin)
  const inWindow = own.filter(entry => isWithin(entry, { since, until }))
  const readable = inWindow.filter(entry => entry.read.value)

  if (readable.length === 0) return describeCounts([], inWindow.length)

  const comments = await listReviewComments(repoFullName, target.prNumber)
  const recovered = readable.map(entry => describeReview(entry, comments, reviewerLogin))
  const counts = describeCounts(recovered, inWindow.length - readable.length)

  await addWalkthrough(target, recovered, { lastOwn: own.at(-1), reviewerLogin, logger })

  const saved = await saveRecoveredPullRequest({ ...target, title: pullRequest.title }, recovered)

  if (saved.deferred) return { ...counts, deferred: true }

  await updateStoredPullRequest(repoFullName, pullRequest)

  if (saved.reviews > 0) await countNewCommits(saved.pullRequestId, { repoFullName, pullRequest }, logger)
  if (recovered.some(review => review.findings.length > 0))
    await readThreads(saved.pullRequestId, target, reviewerLogin)

  return { ...counts, reviews: saved.reviews, completed: saved.completed, findings: saved.findings }
}

import { asc, eq } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviewFindings, prReviews } from './schema.js'
import { upsertPullRequest } from './pr-reviews.js'
import { singleLine } from '../review/markdown.js'
import { REVIEW_FINDING_THREAD, REVIEW_STATUS_DONE, REVIEW_STATUS_QUEUED, REVIEW_STATUS_RUNNING } from '../constants.js'

const UNFINISHED_STATUSES = new Set([REVIEW_STATUS_QUEUED, REVIEW_STATUS_RUNNING])
const GITHUB_REVIEW_ID_RE = /#pullrequestreview-(\d+)$/

function githubReviewIdOf(reviewUrl) {
  return GITHUB_REVIEW_ID_RE.exec(reviewUrl ?? '')?.[1] ?? null
}

function describeFinding(finding, reviewId) {
  return {
    reviewId,
    finalSeverity: finding.severity,
    category: finding.category,
    path: finding.path,
    startLine: finding.startLine,
    line: finding.line,
    title: finding.title,
    body: finding.body,
    suggestion: finding.suggestion,
    fixPrompt: finding.fixPrompt,
    evidence: finding.evidence,
    placement: REVIEW_FINDING_THREAD,
    githubCommentId: finding.githubCommentId,
  }
}

async function insertFindings(tx, reviewId, findings) {
  if (findings.length === 0) return

  await tx.insert(prReviewFindings).values(findings.map(finding => describeFinding(finding, reviewId)))
}

async function insertRecoveredReview(tx, pullRequestId, review) {
  const { kind, headSha, approved, reviewUrl, textFindings, summary, risk, effort, publishedAt } = review
  const [created] = await tx
    .insert(prReviews)
    .values({
      pullRequestId,
      status: REVIEW_STATUS_DONE,
      kind,
      requestedAt: publishedAt,
      finishedAt: publishedAt,
      headSha,
      approved,
      reviewUrl,
      recovered: true,
      textFindings,
      summary,
      risk,
      effort,
    })
    .returning({ id: prReviews.id })

  await insertFindings(tx, created.id, review.findings)

  return { reviews: 1, completed: 0, findings: review.findings.length }
}

function isSameFinding(stored, finding) {
  return stored.path === finding.path && singleLine(stored.title) === finding.title
}

function findStoredMatch(unlinked, finding) {
  const sameLine = unlinked.findIndex(stored => isSameFinding(stored, finding) && stored.line === finding.line)

  return sameLine >= 0 ? sameLine : unlinked.findIndex(stored => isSameFinding(stored, finding))
}

async function linkStoredFindings(tx, stored, findings) {
  const linkedIds = new Set(stored.map(finding => finding.githubCommentId).filter(Boolean))
  const unlinked = stored.filter(finding => finding.placement === REVIEW_FINDING_THREAD && !finding.githubCommentId)
  let linked = 0

  for (const finding of findings.filter(candidate => !linkedIds.has(candidate.githubCommentId))) {
    const index = findStoredMatch(unlinked, finding)
    if (index < 0) continue

    const [match] = unlinked.splice(index, 1)

    await tx
      .update(prReviewFindings)
      .set({ githubCommentId: finding.githubCommentId })
      .where(eq(prReviewFindings.id, match.id))
    linked += 1
  }

  return linked
}

function completedWith(findings) {
  return { reviews: 0, completed: findings > 0 ? 1 : 0, findings }
}

async function completeStoredReview(tx, reviewId, review) {
  const stored = await tx
    .select({
      id: prReviewFindings.id,
      placement: prReviewFindings.placement,
      path: prReviewFindings.path,
      line: prReviewFindings.line,
      title: prReviewFindings.title,
      githubCommentId: prReviewFindings.githubCommentId,
    })
    .from(prReviewFindings)
    .where(eq(prReviewFindings.reviewId, reviewId))
    .orderBy(asc(prReviewFindings.id))

  if (stored.length > 0) return completedWith(await linkStoredFindings(tx, stored, review.findings))

  await insertFindings(tx, reviewId, review.findings)
  await tx
    .update(prReviews)
    .set({ textFindings: review.textFindings, updatedAt: new Date() })
    .where(eq(prReviews.id, reviewId))

  return completedWith(review.findings.length)
}

export function saveRecoveredPullRequest(pullRequest, reviews) {
  return getDb().transaction(async tx => {
    const pullRequestId = await upsertPullRequest(tx, pullRequest, new Date())
    const stored = await tx
      .select({ id: prReviews.id, status: prReviews.status, reviewUrl: prReviews.reviewUrl })
      .from(prReviews)
      .where(eq(prReviews.pullRequestId, pullRequestId))

    if (stored.some(review => UNFINISHED_STATUSES.has(review.status))) return { pullRequestId, deferred: true }

    const storedIds = new Map(stored.map(review => [githubReviewIdOf(review.reviewUrl), review.id]))
    const saved = { pullRequestId, deferred: false, reviews: 0, completed: 0, findings: 0 }

    for (const review of reviews) {
      const storedId = storedIds.get(review.githubReviewId)
      const counts = storedId
        ? await completeStoredReview(tx, storedId, review)
        : await insertRecoveredReview(tx, pullRequestId, review)

      saved.reviews += counts.reviews
      saved.completed += counts.completed
      saved.findings += counts.findings
    }

    return saved
  })
}

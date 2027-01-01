import { and, eq, inArray, isNotNull, isNull, lt, ne, notInArray, or, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviewFindingReplies, prReviewFindings, prReviews, reviewedPullRequests } from './schema.js'
import { upsertFindingReplies } from './pr-review-finding-replies.js'
import { PR_STATE_OPEN } from '../constants.js'

const findings = prReviewFindings
const replies = prReviewFindingReplies
const pulls = reviewedPullRequests

const FINDING_ANSWERED = 'answered'
const FINDING_CLOSED_UNANSWERED = 'closed_unanswered'
const FINDING_UNANSWERED = 'unanswered'

const HAS_LIVE_REPLY = sql`exists (select 1 from ${replies} where ${replies.findingId} = ${findings.id} and ${replies.deletedAt} is null)`
const FINDING_ANSWER_STATE = sql`case when ${HAS_LIVE_REPLY} then ${FINDING_ANSWERED} when ${findings.threadResolvedAt} is not null then ${FINDING_CLOSED_UNANSWERED} else ${FINDING_UNANSWERED} end`

const IS_OPEN_AND_UNANSWERED = and(eq(pulls.state, PR_STATE_OPEN), ne(FINDING_ANSWER_STATE, FINDING_ANSWERED))
const IS_CLOSED_WITHOUT_LAST_READ = and(
  ne(pulls.state, PR_STATE_OPEN),
  or(isNull(pulls.threadsReadAt), lt(pulls.threadsReadAt, pulls.closedAt))
)

export function listWatchedPullRequests() {
  return getDb()
    .selectDistinct({ id: pulls.id, repoFullName: pulls.repoFullName, prNumber: pulls.prNumber })
    .from(pulls)
    .innerJoin(prReviews, eq(prReviews.pullRequestId, pulls.id))
    .innerJoin(findings, eq(findings.reviewId, prReviews.id))
    .where(and(isNotNull(findings.githubCommentId), or(IS_OPEN_AND_UNANSWERED, IS_CLOSED_WITHOUT_LAST_READ)))
    .orderBy(pulls.id)
}

export function listThreadedFindings(pullRequestId) {
  return getDb()
    .select({ id: findings.id, githubCommentId: findings.githubCommentId, githubThreadId: findings.githubThreadId })
    .from(findings)
    .innerJoin(prReviews, eq(findings.reviewId, prReviews.id))
    .where(and(eq(prReviews.pullRequestId, pullRequestId), isNotNull(findings.githubCommentId)))
}

function saveFindingThread(tx, { findingId, threadId, isResolved, resolvedBy }, readAt) {
  return tx
    .update(findings)
    .set({
      githubThreadId: sql`coalesce(${findings.githubThreadId}, ${threadId})`,
      threadResolvedBy: isResolved ? resolvedBy : null,
      threadResolvedAt: isResolved ? sql`coalesce(${findings.threadResolvedAt}, ${readAt})` : null,
    })
    .where(eq(findings.id, findingId))
}

async function markMissingRepliesDeleted(tx, findingThreads, readAt) {
  const complete = findingThreads.filter(thread => thread.hasAllComments)

  if (complete.length === 0) return

  const seenIds = complete.flatMap(thread => thread.replies.map(reply => reply.githubCommentId))

  await tx
    .update(replies)
    .set({ deletedAt: readAt, updatedAt: new Date() })
    .where(
      and(
        inArray(
          replies.findingId,
          complete.map(thread => thread.findingId)
        ),
        isNull(replies.deletedAt),
        lt(replies.createdAt, readAt),
        notInArray(replies.githubCommentId, seenIds)
      )
    )
}

async function saveReplies(tx, findingThreads, readAt) {
  const rows = findingThreads.flatMap(thread =>
    thread.replies.map(reply => ({ ...reply, findingId: thread.findingId }))
  )

  if (rows.length > 0) await upsertFindingReplies(tx, rows)

  await markMissingRepliesDeleted(tx, findingThreads, readAt)
}

export async function saveThreadReading(pullRequestId, { readAt, findingThreads }) {
  await getDb().transaction(async tx => {
    const [pull] = await tx
      .select({ threadsReadAt: pulls.threadsReadAt })
      .from(pulls)
      .where(eq(pulls.id, pullRequestId))
      .for('update')

    if (!pull || pull.threadsReadAt > readAt) return

    for (const thread of findingThreads) await saveFindingThread(tx, thread, readAt)

    await saveReplies(tx, findingThreads, readAt)
    await tx.update(pulls).set({ threadsReadAt: readAt }).where(eq(pulls.id, pullRequestId))
  })
}

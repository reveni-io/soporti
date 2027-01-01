import { and, eq, inArray, isNotNull, isNull, lt, ne, notInArray, or, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviewFindingReplies, prReviewFindings, prReviews, reviewedPullRequests } from './schema.js'
import { upsertFindingReplies } from './pr-review-finding-replies.js'
import { PR_STATE_OPEN, REVIEW_ANSWER_DECLINED, REVIEW_ANSWER_FIXED } from '../constants.js'

const FINDING_CLOSED_UNANSWERED = 'closed_unanswered'
const FINDING_UNANSWERED = 'unanswered'
const ANSWERS = [REVIEW_ANSWER_FIXED, REVIEW_ANSWER_DECLINED]

const LAST_ANSWER = sql`(select ${prReviewFindingReplies.decision} from ${prReviewFindingReplies} where ${prReviewFindingReplies.findingId} = ${prReviewFindings.id} and ${prReviewFindingReplies.deletedAt} is null and ${inArray(prReviewFindingReplies.decision, ANSWERS)} order by ${prReviewFindingReplies.githubCreatedAt} desc, ${prReviewFindingReplies.id} desc limit 1)`
const NO_ANSWER_STATE = sql`case when ${prReviewFindings.threadResolvedAt} is not null then ${FINDING_CLOSED_UNANSWERED} else ${FINDING_UNANSWERED} end`
const FINDING_ANSWER_STATE = sql`case when ${prReviewFindings.fixedCheckedAt} is not null then ${REVIEW_ANSWER_FIXED} else coalesce(${LAST_ANSWER}, ${NO_ANSWER_STATE}) end`

const IS_OPEN_AND_UNANSWERED = and(
  eq(reviewedPullRequests.state, PR_STATE_OPEN),
  notInArray(FINDING_ANSWER_STATE, ANSWERS)
)
const IS_CLOSED_WITHOUT_LAST_READ = and(
  ne(reviewedPullRequests.state, PR_STATE_OPEN),
  or(isNull(reviewedPullRequests.threadsReadAt), lt(reviewedPullRequests.threadsReadAt, reviewedPullRequests.closedAt))
)

export function listWatchedPullRequests() {
  return getDb()
    .selectDistinct({
      id: reviewedPullRequests.id,
      repoFullName: reviewedPullRequests.repoFullName,
      prNumber: reviewedPullRequests.prNumber,
    })
    .from(reviewedPullRequests)
    .innerJoin(prReviews, eq(prReviews.pullRequestId, reviewedPullRequests.id))
    .innerJoin(prReviewFindings, eq(prReviewFindings.reviewId, prReviews.id))
    .where(and(isNotNull(prReviewFindings.githubCommentId), or(IS_OPEN_AND_UNANSWERED, IS_CLOSED_WITHOUT_LAST_READ)))
    .orderBy(reviewedPullRequests.id)
}

export function listThreadedFindings(pullRequestId) {
  return getDb()
    .select({
      id: prReviewFindings.id,
      githubCommentId: prReviewFindings.githubCommentId,
      githubThreadId: prReviewFindings.githubThreadId,
    })
    .from(prReviewFindings)
    .innerJoin(prReviews, eq(prReviewFindings.reviewId, prReviews.id))
    .where(and(eq(prReviews.pullRequestId, pullRequestId), isNotNull(prReviewFindings.githubCommentId)))
}

function saveFindingThread(tx, { findingId, threadId, isResolved, resolvedBy }, readAt) {
  return tx
    .update(prReviewFindings)
    .set({
      githubThreadId: sql`coalesce(${prReviewFindings.githubThreadId}, ${threadId})`,
      threadResolvedBy: isResolved ? resolvedBy : null,
      threadResolvedAt: isResolved ? sql`coalesce(${prReviewFindings.threadResolvedAt}, ${readAt})` : null,
    })
    .where(eq(prReviewFindings.id, findingId))
}

async function markMissingRepliesDeleted(tx, findingThreads, readAt) {
  const complete = findingThreads.filter(thread => thread.hasAllComments)

  if (complete.length === 0) return

  const seenIds = complete.flatMap(thread => thread.replies.map(reply => reply.githubCommentId))

  await tx
    .update(prReviewFindingReplies)
    .set({ deletedAt: readAt, updatedAt: new Date() })
    .where(
      and(
        inArray(
          prReviewFindingReplies.findingId,
          complete.map(thread => thread.findingId)
        ),
        isNull(prReviewFindingReplies.deletedAt),
        lt(prReviewFindingReplies.createdAt, readAt),
        notInArray(prReviewFindingReplies.githubCommentId, seenIds)
      )
    )
}

async function saveReplies(tx, findingThreads, readAt) {
  const rows = findingThreads.flatMap(thread => {
    return thread.replies.map(reply => ({ ...reply, findingId: thread.findingId }))
  })

  if (rows.length > 0) await upsertFindingReplies(tx, rows)

  await markMissingRepliesDeleted(tx, findingThreads, readAt)
}

export async function saveThreadReading(pullRequestId, { readAt, findingThreads }) {
  await getDb().transaction(async tx => {
    const [pull] = await tx
      .select({ threadsReadAt: reviewedPullRequests.threadsReadAt })
      .from(reviewedPullRequests)
      .where(eq(reviewedPullRequests.id, pullRequestId))
      .for('update')

    if (!pull || pull.threadsReadAt > readAt) return

    for (const thread of findingThreads) await saveFindingThread(tx, thread, readAt)

    await saveReplies(tx, findingThreads, readAt)
    await tx
      .update(reviewedPullRequests)
      .set({ threadsReadAt: readAt })
      .where(eq(reviewedPullRequests.id, pullRequestId))
  })
}

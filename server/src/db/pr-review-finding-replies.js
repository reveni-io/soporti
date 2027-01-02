import { and, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviewFindingReplies, prReviewFindings, prReviews, reviewedPullRequests } from './schema.js'
import { GITHUB_TRUSTED_ASSOCIATIONS } from '../constants.js'

const MAX_EARLIER_REPLIES = 10
const RETRIED_FIRST_ATTEMPTS = 3

const IS_NEWER_EDIT = sql`excluded.github_updated_at >= ${prReviewFindingReplies.githubUpdatedAt}`
const IS_NEW_TEXT = sql`${IS_NEWER_EDIT} and excluded.body is distinct from ${prReviewFindingReplies.body}`
const RETRIED_TOO_OFTEN_LAST = sql`${prReviewFindingReplies.readAttempts} >= ${RETRIED_FIRST_ATTEMPTS}`
const RETRIED_BEFORE_UNREAD = sql`${prReviewFindingReplies.readAttempts} = 0`
const LONGEST_WAITING_FIRST = sql`${prReviewFindingReplies.readStartedAt} asc nulls first`

export function upsertFindingReplies(handle, rows) {
  return handle
    .insert(prReviewFindingReplies)
    .values(rows)
    .onConflictDoUpdate({
      target: prReviewFindingReplies.githubCommentId,
      set: {
        body: sql`case when ${IS_NEWER_EDIT} then excluded.body else ${prReviewFindingReplies.body} end`,
        url: sql`coalesce(excluded.url, ${prReviewFindingReplies.url})`,
        githubUpdatedAt: sql`greatest(excluded.github_updated_at, ${prReviewFindingReplies.githubUpdatedAt})`,
        deletedAt: sql`coalesce(${prReviewFindingReplies.deletedAt}, excluded.deleted_at)`,
        authorAssociation: sql`coalesce(excluded.author_association, ${prReviewFindingReplies.authorAssociation})`,
        decision: sql`case when ${IS_NEW_TEXT} then null else ${prReviewFindingReplies.decision} end`,
        readStartedAt: sql`case when ${IS_NEW_TEXT} then null else ${prReviewFindingReplies.readStartedAt} end`,
        readAttempts: sql`case when ${IS_NEW_TEXT} then 0 else ${prReviewFindingReplies.readAttempts} end`,
        updatedAt: new Date(),
      },
    })
}

async function findFindingIdByComment(githubCommentId) {
  const [finding] = await getDb()
    .select({ id: prReviewFindings.id })
    .from(prReviewFindings)
    .where(eq(prReviewFindings.githubCommentId, githubCommentId))
    .orderBy(desc(prReviewFindings.id))
    .limit(1)

  return finding?.id ?? null
}

export async function saveFindingReply(inReplyToId, reply) {
  const findingId = await findFindingIdByComment(inReplyToId)

  if (!findingId) return false

  await upsertFindingReplies(getDb(), [{ ...reply, findingId }])

  return true
}

export async function claimUnreadReply(leaseCutoff) {
  const db = getDb()
  const next = db
    .select({ id: prReviewFindingReplies.id })
    .from(prReviewFindingReplies)
    .where(
      and(
        isNull(prReviewFindingReplies.decision),
        isNull(prReviewFindingReplies.deletedAt),
        inArray(prReviewFindingReplies.authorAssociation, GITHUB_TRUSTED_ASSOCIATIONS),
        or(isNull(prReviewFindingReplies.readStartedAt), lt(prReviewFindingReplies.readStartedAt, leaseCutoff))
      )
    )
    .orderBy(
      RETRIED_TOO_OFTEN_LAST,
      RETRIED_BEFORE_UNREAD,
      LONGEST_WAITING_FIRST,
      desc(prReviewFindingReplies.githubCreatedAt)
    )
    .limit(1)
    .for('update', { skipLocked: true })

  const [reply] = await db
    .update(prReviewFindingReplies)
    .set({ readStartedAt: new Date(), readAttempts: sql`${prReviewFindingReplies.readAttempts} + 1` })
    .where(inArray(prReviewFindingReplies.id, next))
    .returning({
      id: prReviewFindingReplies.id,
      findingId: prReviewFindingReplies.findingId,
      githubCommentId: prReviewFindingReplies.githubCommentId,
      author: prReviewFindingReplies.author,
      body: prReviewFindingReplies.body,
      githubCreatedAt: prReviewFindingReplies.githubCreatedAt,
    })

  return reply ?? null
}

export async function loadReplyConversation({ findingId, githubCreatedAt }) {
  const db = getDb()
  const [finding] = await db
    .select({
      title: prReviewFindings.title,
      body: prReviewFindings.body,
      repoFullName: reviewedPullRequests.repoFullName,
      prNumber: reviewedPullRequests.prNumber,
    })
    .from(prReviewFindings)
    .innerJoin(prReviews, eq(prReviews.id, prReviewFindings.reviewId))
    .innerJoin(reviewedPullRequests, eq(reviewedPullRequests.id, prReviews.pullRequestId))
    .where(eq(prReviewFindings.id, findingId))

  const latestEarlier = await db
    .select({ author: prReviewFindingReplies.author, body: prReviewFindingReplies.body })
    .from(prReviewFindingReplies)
    .where(
      and(
        eq(prReviewFindingReplies.findingId, findingId),
        isNull(prReviewFindingReplies.deletedAt),
        lt(prReviewFindingReplies.githubCreatedAt, githubCreatedAt)
      )
    )
    .orderBy(desc(prReviewFindingReplies.githubCreatedAt), desc(prReviewFindingReplies.id))
    .limit(MAX_EARLIER_REPLIES)

  return { finding, earlier: latestEarlier.reverse() }
}

export function saveReplyDecision({ id, body }, decision) {
  return getDb()
    .update(prReviewFindingReplies)
    .set({ decision, updatedAt: new Date() })
    .where(and(eq(prReviewFindingReplies.id, id), eq(prReviewFindingReplies.body, body)))
}

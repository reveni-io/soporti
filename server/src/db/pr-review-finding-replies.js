import { desc, eq, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviewFindingReplies, prReviewFindings } from './schema.js'

const IS_NEWER_EDIT = sql`excluded.github_updated_at >= ${prReviewFindingReplies.githubUpdatedAt}`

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

  if (!findingId) return

  await upsertFindingReplies(getDb(), [{ ...reply, findingId }])
}

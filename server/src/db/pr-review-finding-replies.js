import { desc, eq, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviewFindingReplies, prReviewFindings } from './schema.js'

const replies = prReviewFindingReplies
const IS_NEWER_EDIT = sql`excluded.github_updated_at >= ${replies.githubUpdatedAt}`

function upsertFindingReplies(handle, rows) {
  return handle
    .insert(replies)
    .values(rows)
    .onConflictDoUpdate({
      target: replies.githubCommentId,
      set: {
        body: sql`case when ${IS_NEWER_EDIT} then excluded.body else ${replies.body} end`,
        url: sql`coalesce(excluded.url, ${replies.url})`,
        githubUpdatedAt: sql`greatest(excluded.github_updated_at, ${replies.githubUpdatedAt})`,
        deletedAt: sql`coalesce(${replies.deletedAt}, excluded.deleted_at)`,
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

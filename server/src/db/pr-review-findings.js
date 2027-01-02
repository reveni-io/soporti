import { eq, inArray, or, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviewFindings, prReviews } from './schema.js'
import { isCurrentRun } from './pr-reviews.js'

export async function saveReviewFindings(run, findings) {
  await getDb().transaction(async tx => {
    const [current] = await tx.select({ id: prReviews.id }).from(prReviews).where(isCurrentRun(run)).for('update')
    if (!current) return

    await tx.delete(prReviewFindings).where(eq(prReviewFindings.reviewId, run.id))

    if (findings.length === 0) return

    await tx.insert(prReviewFindings).values(findings.map(finding => ({ ...finding, reviewId: run.id })))
  })
}

export async function saveCheckedFixes(threads, { headSha }) {
  if (threads.length === 0) return

  const checkedAt = new Date()
  const threadIds = threads.map(thread => thread.id)
  const commentIds = threads.map(thread => String(thread.commentId))

  await getDb()
    .update(prReviewFindings)
    .set({
      fixedCheckedSha: sql`coalesce(${prReviewFindings.fixedCheckedSha}, ${headSha})`,
      fixedCheckedAt: sql`coalesce(${prReviewFindings.fixedCheckedAt}, ${checkedAt})`,
    })
    .where(
      or(inArray(prReviewFindings.githubThreadId, threadIds), inArray(prReviewFindings.githubCommentId, commentIds))
    )
}

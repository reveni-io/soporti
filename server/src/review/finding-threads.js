import { listCommentsOfReview, listReviewThreads } from '../github/client.js'
import { renderInlineComment } from './render.js'

const LINE_ENDINGS = /\r\n?/g
const TRAILING_SPACES = /[ \t]+$/gm

export async function linkFindingThreads({ repoFullName, prNumber, reviewId, inline }, { logger }) {
  if (inline.length === 0) return new Map()

  try {
    const [comments, { threads }] = await Promise.all([
      listCommentsOfReview(repoFullName, prNumber, reviewId),
      listReviewThreads(repoFullName, prNumber),
    ])

    return matchComments(inline, comments, threads)
  } catch (err) {
    logger.warn(
      `[review] Could not link the findings of ${repoFullName}#${prNumber} to their GitHub threads (${err.message}); saving them without ids`
    )
    return new Map()
  }
}

function matchComments(inline, comments, threads) {
  const unclaimed = comments.map(({ id, path, body }) => ({ id: String(id), path, body: normalizeBody(body) }))
  const threadIds = new Map(threads.filter(startsWithKnownComment).map(thread => [firstCommentId(thread), thread.id]))
  const links = inline.map(finding => [finding, claimComment(finding, unclaimed, threadIds)])

  return new Map(links.filter(([, link]) => link))
}

function startsWithKnownComment({ comments }) {
  return Boolean(comments[0]?.databaseId)
}

function firstCommentId({ comments }) {
  return String(comments[0].databaseId)
}

function claimComment(finding, unclaimed, threadIds) {
  const body = normalizeBody(renderInlineComment(finding))
  const index = unclaimed.findIndex(comment => comment.path === finding.path && comment.body === body)
  if (index === -1) return null

  const [comment] = unclaimed.splice(index, 1)

  return { githubCommentId: comment.id, githubThreadId: threadIds.get(comment.id) ?? null }
}

function normalizeBody(body) {
  return body.replace(LINE_ENDINGS, '\n').replace(TRAILING_SPACES, '').trim()
}

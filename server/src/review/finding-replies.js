import { saveFindingReply } from '../db/pr-review-finding-replies.js'
import { isSameLogin } from '../github/sanitize.js'
import { redactSecrets } from './output-guard.js'
import { readUnreadReplies } from './reply-reading.js'
import { GITHUB_REVIEW_COMMENT_EVENT } from '../constants.js'

const DELETED_ACTION = 'deleted'
const REPLY_ACTIONS = new Set(['created', 'edited', DELETED_ACTION])

export function describeReply({ id, author, body, url, createdAt, updatedAt }, { deletedAt = null } = {}) {
  return {
    githubCommentId: String(id),
    author: author ?? '',
    body: redactSecrets(body ?? ''),
    url: url ?? null,
    githubCreatedAt: new Date(createdAt),
    githubUpdatedAt: new Date(updatedAt),
    deletedAt,
  }
}

function describeReviewComment(comment, options) {
  const { id, user, body, html_url: url, created_at: createdAt, updated_at: updatedAt } = comment

  return describeReply({ id, author: user?.login, body, url, createdAt, updatedAt }, options)
}

export function detectFindingReply({ eventName, payload, reviewerLogin }) {
  if (eventName !== GITHUB_REVIEW_COMMENT_EVENT || !REPLY_ACTIONS.has(payload?.action)) return null
  if (!reviewerLogin) return null

  const comment = payload.comment

  if (!comment?.id || !comment.in_reply_to_id) return null
  if (isSameLogin(comment.user?.login, reviewerLogin)) return null

  const deletedAt = payload.action === DELETED_ACTION ? new Date() : null

  return { inReplyToId: String(comment.in_reply_to_id), reply: describeReviewComment(comment, { deletedAt }) }
}

export async function recordFindingReply({ inReplyToId, reply }, { logger = console } = {}) {
  try {
    const isSaved = await saveFindingReply(inReplyToId, reply)

    if (isSaved && !reply.deletedAt) readUnreadReplies({ logger })
  } catch (err) {
    logger.error('[review] Failed to save the reply %s to the comment %s:', reply.githubCommentId, inReplyToId, err)
  }
}

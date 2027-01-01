import { saveFindingReply } from '../db/pr-review-finding-replies.js'
import { isSameLogin } from '../github/sanitize.js'
import { redactSecrets } from './output-guard.js'
import { GITHUB_REVIEW_COMMENT_EVENT } from '../constants.js'

const DELETED_ACTION = 'deleted'
const REPLY_ACTIONS = new Set(['created', 'edited', DELETED_ACTION])

function describeReply(comment, { deletedAt }) {
  return {
    githubCommentId: String(comment.id),
    author: comment.user?.login ?? '',
    body: redactSecrets(comment.body ?? ''),
    url: comment.html_url ?? null,
    githubCreatedAt: new Date(comment.created_at),
    githubUpdatedAt: new Date(comment.updated_at),
    deletedAt,
  }
}

export function detectFindingReply({ eventName, payload, reviewerLogin }) {
  if (eventName !== GITHUB_REVIEW_COMMENT_EVENT || !REPLY_ACTIONS.has(payload?.action)) return null
  if (!reviewerLogin) return null

  const comment = payload.comment

  if (!comment?.id || !comment.in_reply_to_id) return null
  if (isSameLogin(comment.user?.login, reviewerLogin)) return null

  const deletedAt = payload.action === DELETED_ACTION ? new Date() : null

  return { inReplyToId: String(comment.in_reply_to_id), reply: describeReply(comment, { deletedAt }) }
}

export async function recordFindingReply({ inReplyToId, reply }, { logger = console } = {}) {
  try {
    await saveFindingReply(inReplyToId, reply)
  } catch (err) {
    logger.error('[review] Failed to save the reply %s to the comment %s:', reply.githubCommentId, inReplyToId, err)
  }
}

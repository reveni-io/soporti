import {
  GITHUB_REVIEW_COMMENT_EVENT,
  GITHUB_TRUSTED_ASSOCIATIONS,
  PR_HEAD_PLACEHOLDER,
  REVIEW_KIND_MENTION,
  REVIEW_KIND_MENTION_COMMAND,
} from '../constants.js'
import { buildTrigger, requesterOtherThanAuthor } from './trigger.js'
import { redactSecrets } from './output-guard.js'

const REPO_FULL_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const TRUSTED_ASSOCIATIONS = new Set(GITHUB_TRUSTED_ASSOCIATIONS)

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function mentionsLogin(body, login) {
  return new RegExp(`(^|[^\\w@])@${escapeRegExp(login)}(?![\\w-])`, 'i').test(body)
}

function isReviewCommand(comment, login) {
  return new RegExp(`^\\s*@${escapeRegExp(login)}\\s+review(?![\\w-])`, 'i').test(comment.body)
}

function resolveTitle(payload) {
  return redactSecrets(payload.issue?.title ?? payload.pull_request?.title ?? '')
}

function resolvePrAuthor(payload) {
  return payload.issue?.user?.login ?? payload.pull_request?.user?.login ?? ''
}

function resolvePrNumber(eventName, payload) {
  if (eventName === 'issue_comment') return payload.issue?.pull_request ? payload.issue.number : null
  if (eventName === GITHUB_REVIEW_COMMENT_EVENT) return payload.pull_request?.number ?? null

  return null
}

export function detectMention({ eventName, payload, reviewerLogin }) {
  if (!reviewerLogin) return null
  if (payload?.action !== 'created') return null

  const comment = payload.comment
  if (!comment?.id || !comment.body) return null

  const author = comment.user?.login ?? ''
  if (author.toLowerCase() === reviewerLogin.toLowerCase()) return null
  if (!TRUSTED_ASSOCIATIONS.has(comment.author_association)) return null
  if (!mentionsLogin(comment.body, reviewerLogin)) return null

  const repoFullName = payload.repository?.full_name
  if (!repoFullName || !REPO_FULL_NAME.test(repoFullName)) return null

  const prNumber = resolvePrNumber(eventName, payload)
  if (!prNumber) return null

  const channel = eventName === 'issue_comment' ? 'issue' : 'review_thread'
  const pr = { number: prNumber, title: resolveTitle(payload), authorLogin: resolvePrAuthor(payload) }

  if (isReviewCommand(comment, reviewerLogin)) return buildReviewCommand(channel, repoFullName, pr, comment)
  if (channel === 'issue') return buildMention(channel, repoFullName, pr, comment)

  return {
    ...buildMention(channel, repoFullName, pr, comment),
    path: comment.path ?? null,
    line: comment.line ?? null,
    diffHunk: comment.diff_hunk ?? '',
    inReplyToId: comment.in_reply_to_id ?? null,
  }
}

function buildReviewCommand(channel, repoFullName, pr, comment) {
  const current = { ...pr, head: { sha: PR_HEAD_PLACEHOLDER } }
  const requestedBy = requesterOtherThanAuthor(comment.user?.login, pr.authorLogin)

  return {
    ...buildTrigger(REVIEW_KIND_MENTION_COMMAND, repoFullName, current, requestedBy),
    channel,
    commentId: comment.id,
  }
}

function buildMention(channel, repoFullName, { number: prNumber, title, authorLogin }, comment) {
  return {
    kind: REVIEW_KIND_MENTION,
    channel,
    repoFullName,
    prNumber,
    title,
    commentId: comment.id,
    commentBody: comment.body,
    commentAuthor: comment.user?.login ?? '',
    requestedBy: requesterOtherThanAuthor(comment.user?.login, authorLogin),
    dedupeKey: `${repoFullName}#${prNumber}@mention-${comment.id}`,
  }
}

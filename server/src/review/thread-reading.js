import { listReviewThreads } from '../github/client.js'
import { isSameLogin } from '../github/sanitize.js'
import { updateStoredPullRequest } from '../db/pr-reviews.js'
import { listThreadedFindings, saveThreadReading } from '../db/pr-review-threads.js'
import { describeReply } from './finding-replies.js'

function firstCommentId({ comments }) {
  const databaseId = comments[0]?.databaseId

  return databaseId ? String(databaseId) : null
}

function isReply(comment, finding, reviewerLogin) {
  if (!comment.databaseId || String(comment.databaseId) === finding.githubCommentId) return false

  return !isSameLogin(comment.author, reviewerLogin)
}

function describeFindingThread(finding, thread, reviewerLogin) {
  return {
    findingId: finding.id,
    threadId: thread.id,
    isResolved: thread.isResolved,
    resolvedBy: thread.resolvedBy,
    hasAllComments: thread.hasAllComments,
    replies: thread.comments
      .filter(comment => isReply(comment, finding, reviewerLogin))
      .map(comment => describeReply({ ...comment, id: comment.databaseId })),
  }
}

function matchFindingThreads(findings, threads, reviewerLogin) {
  const byId = new Map(threads.map(thread => [thread.id, thread]))
  const byFirstComment = new Map(threads.map(thread => [firstCommentId(thread), thread]))

  return findings.flatMap(finding => {
    const thread = byId.get(finding.githubThreadId) ?? byFirstComment.get(finding.githubCommentId)

    return thread ? [describeFindingThread(finding, thread, reviewerLogin)] : []
  })
}

export async function saveFindingThreads(pullRequestId, { readAt, threads }, { reviewerLogin }) {
  const findings = await listThreadedFindings(pullRequestId)

  if (findings.length === 0) return

  const findingThreads = matchFindingThreads(findings, threads, reviewerLogin)

  await saveThreadReading(pullRequestId, { readAt, findingThreads })
}

export async function readFindingThreads({ id, repoFullName, prNumber }, { reviewerLogin }) {
  const readAt = new Date()
  const { pullRequest, threads } = await listReviewThreads(repoFullName, prNumber)

  await updateStoredPullRequest(repoFullName, pullRequest)
  await saveFindingThreads(id, { readAt, threads }, { reviewerLogin })
}

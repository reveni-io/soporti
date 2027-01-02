import {
  PR_ACTION_CLOSED,
  PR_ACTION_EDITED,
  PR_ACTION_REOPENED,
  PR_ACTION_SYNCHRONIZE,
  PR_HEAD_PLACEHOLDER,
  REVIEW_KIND_SOPORTI,
  REVIEW_KIND_SYNCHRONIZE,
} from '../constants.js'
import { isSameLogin } from '../github/sanitize.js'

const REPO_FULL_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const PULL_REQUEST_EVENT = 'pull_request'
const TRACKED_CHANGES = new Set([PR_ACTION_CLOSED, PR_ACTION_REOPENED, PR_ACTION_EDITED, PR_ACTION_SYNCHRONIZE])

export function detectPullRequestChange({ eventName, payload }) {
  if (eventName !== PULL_REQUEST_EVENT || !TRACKED_CHANGES.has(payload?.action)) return null

  const pr = payload.pull_request
  const repoFullName = payload.repository?.full_name

  if (!pr?.number || !repoFullName || !REPO_FULL_NAME.test(repoFullName)) return null

  return { action: payload.action, repoFullName, pr }
}

export function detectTrigger({ eventName, payload, reviewerLogin, label, reviewOnPush = false, pushDebounceMs = 0 }) {
  if (eventName !== PULL_REQUEST_EVENT) return null

  const pr = payload?.pull_request
  if (!pr || pr.state !== 'open') return null
  if (!pr.head?.sha) return null

  const repoFullName = payload.repository?.full_name
  if (!repoFullName || !REPO_FULL_NAME.test(repoFullName)) return null

  const requestedBy = payload.sender?.login

  if (payload.action === 'review_requested') {
    const requested = payload.requested_reviewer?.login
    if (!requested || !reviewerLogin) return null
    if (requested.toLowerCase() !== reviewerLogin.toLowerCase()) return null
    return buildTrigger('review_requested', repoFullName, pr, requestedBy)
  }

  if (payload.action === 'labeled') {
    const added = payload.label?.name
    if (!label || !added || added.toLowerCase() !== label.toLowerCase()) return null
    return buildTrigger('labeled', repoFullName, pr, requestedBy)
  }

  if (payload.action === 'synchronize') {
    if (!reviewOnPush || pr.draft || !hasLabel(pr, label)) return null
    return { ...buildTrigger(REVIEW_KIND_SYNCHRONIZE, repoFullName, pr, requestedBy), delayMs: pushDebounceMs }
  }

  return null
}

function hasLabel(pr, label) {
  if (!label || !Array.isArray(pr.labels)) return false

  const wanted = label.toLowerCase()
  return pr.labels.some(candidate => candidate?.name?.toLowerCase() === wanted)
}

export function requesterOtherThanAuthor(login, authorLogin) {
  if (!login || isSameLogin(login, authorLogin)) return null

  return login
}

export function buildTrigger(kind, repoFullName, pr, requestedBy) {
  return {
    kind,
    requestedBy: requesterOtherThanAuthor(requestedBy, pr.user?.login),
    repoFullName,
    prNumber: pr.number,
    headSha: pr.head.sha,
    baseRef: pr.base?.ref ?? '',
    title: pr.title ?? '',
    body: pr.body ?? '',
    authorLogin: pr.user?.login ?? '',
    draft: Boolean(pr.draft),
    changedLines: (pr.additions ?? 0) + (pr.deletions ?? 0),
    dedupeKey: `${repoFullName}#${pr.number}@${pr.head.sha}`,
    supersedeKey: `${repoFullName}#${pr.number}`,
  }
}

export function buildSoportiTrigger({ repoFullName, prNumber, title }, requestedBy) {
  const pr = { number: prNumber, title, head: { sha: PR_HEAD_PLACEHOLDER } }

  return buildTrigger(REVIEW_KIND_SOPORTI, repoFullName, pr, requestedBy)
}

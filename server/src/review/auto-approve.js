import { buildGuardTools } from '../agent/guard-tools.js'
import { REVIEW_EVENT_APPROVE, REVIEW_EVENT_COMMENT } from '../constants.js'
import { getFileText } from '../github/client.js'
import { checkContent } from '../guards/check.js'
import { findGuardByName, listUsableGuards } from '../guards/registry.js'

const REVIEW_MD_PATH = 'REVIEW.md'
const HTTP_NOT_FOUND = 404
const USE_GUARDS_RE = /Use the guards[*_]*:[\s*_]*((?:["“][^"“”]+["”][\s*_,]*)+)/i
const GUARD_NAME_RE = /["“]([^"“”]+)["”]/g
const UNKNOWN_GUARD = 'there is no guard with this name ready to use: it needs questions and the Jev API key'

function describePullRequest({ pullRequest, files }) {
  return {
    pullRequest: {
      repository: pullRequest.repoFullName,
      number: pullRequest.prNumber,
      title: pullRequest.title,
      description: pullRequest.body,
    },
    diff: files
      .filter(file => !file.generated && typeof file.patch === 'string')
      .map(file => `--- ${file.filename}\n${file.patch}`)
      .join('\n'),
  }
}

async function readBaseReviewMd({ repoFullName, baseRef }, logger) {
  try {
    return await getFileText(repoFullName, REVIEW_MD_PATH, baseRef)
  } catch (err) {
    if (err.status !== HTTP_NOT_FOUND) {
      logger.warn(`[review] Could not read the ${REVIEW_MD_PATH} of ${repoFullName}@${baseRef} (${err.message})`)
    }

    return null
  }
}

function findRequestedGuards(reviewMd) {
  const line = reviewMd?.split('\n').find(text => USE_GUARDS_RE.test(text))
  if (!line) return null

  const [, list] = line.match(USE_GUARDS_RE)
  const names = [...list.matchAll(GUARD_NAME_RE)].map(([, name]) => name.trim())
  const unique = names.filter(
    (name, index) => names.findIndex(other => other.toLowerCase() === name.toLowerCase()) === index
  )

  return { request: line.trim(), names: unique }
}

function checkRequested(guards, { request, names }, { content, attach }) {
  return Promise.all(
    names.map(async name => {
      const guard = findGuardByName(guards, name)
      if (!guard) return { guard: name, reason: UNKNOWN_GUARD, review: null, required: true }

      return { ...(await checkContent(guard, { request, content, attach })), required: true }
    })
  )
}

function withoutRequested(guards, requested) {
  const requestedIds = new Set((requested?.names ?? []).map(name => findGuardByName(guards, name)?.id))

  return guards.filter(guard => !requestedIds.has(guard.id))
}

export async function buildReviewGuards(context, { logger = console } = {}) {
  const checks = []

  try {
    const [guards, reviewMd] = await Promise.all([listUsableGuards(), readBaseReviewMd(context.pullRequest, logger)])
    const requested = findRequestedGuards(reviewMd)
    const attach = describePullRequest(context)

    if (requested) checks.push(...(await checkRequested(guards, requested, { content: reviewMd, attach })))

    const offered = withoutRequested(guards, requested)
    if (offered.length === 0) return { tools: [], checks }

    const review = { attach, onChecked: check => checks.push(check) }

    return { tools: buildGuardTools({ guards: offered, review }), checks }
  } catch (err) {
    logger.error(`[review] Could not load the guards for ${context.pullRequest.repoFullName}:`, err)
    return { tools: [], checks }
  }
}

function toCheck({ guard, reason, review, required = false }) {
  return {
    guard,
    required,
    answered: review !== null,
    reason: review ? null : reason,
    setVersion: review?.setVersion ?? null,
    minConfidence: review?.minConfidence ?? null,
    rows: review?.rows ?? [],
  }
}

function hasWarning(check) {
  return check.rows.some(row => row.flagged || row.unsure)
}

function canGuardsApprove(checks) {
  return checks.some(check => check.required) && checks.every(check => check.answered)
}

function resolveGuardedEvent(todayEvent, lowRisk, checks) {
  if (checks.some(hasWarning)) return { event: REVIEW_EVENT_COMMENT, byGuards: false }
  if (lowRisk && canGuardsApprove(checks)) return { event: REVIEW_EVENT_APPROVE, byGuards: true }

  return { event: todayEvent, byGuards: false }
}

export function decideAutoApprove({ todayEvent, lowRisk, guardChecks }) {
  if (guardChecks.length === 0) return { event: todayEvent, autoApprove: null }

  const checks = guardChecks.map(toCheck)
  const { event, byGuards } = resolveGuardedEvent(todayEvent, lowRisk, checks)

  return { event, autoApprove: { approve: event === REVIEW_EVENT_APPROVE, byGuards, lowRisk, checks } }
}

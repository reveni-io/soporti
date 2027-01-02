import { acquireWorkspace } from './workspace.js'
import {
  getPullRequest,
  createPullRequestReview,
  createIssueComment,
  createIssueReaction,
  deleteIssueReaction,
} from '../github/client.js'
import { partitionFindings, findUnreviewedFiles } from './diff.js'
import { loadPullRequestContext, refreshTrigger } from './pr-context.js'
import { buildReviewToolkit } from './agent.js'
import { runReviewTeam } from './team.js'
import { verifyFindings } from './verify.js'
import { listStandardsPaths } from './standards.js'
import { classifyMergeRisk, effortLevel, renderInlineComment, renderReviewBody, renderWalkthrough } from './render.js'
import { buildReviewerSuggestion } from './reviewer-suggestions.js'
import { upsertWalkthrough } from './walkthrough.js'
import { resolveFixedThreads, selectFixedThreads } from './fixed-threads.js'
import { buildReviewGuards, decideAutoApprove } from './auto-approve.js'
import { shortSha } from '../github/sanitize.js'
import { createReviewRecord } from './record.js'
import { describeFindings } from './finding-records.js'
import { linkFindingThreads } from './finding-threads.js'
import {
  PR_HEAD_PLACEHOLDER,
  REVIEW_BLOCKING_SEVERITIES,
  REVIEW_CANCELLED_PR_CLOSED,
  REVIEW_EVENT_APPROVE,
  REVIEW_EVENT_COMMENT,
  REVIEW_PASS_FAILED,
  REVIEW_SEVERITIES,
  REVIEW_STEP_CHECKING,
  REVIEW_STEP_CODE,
  REVIEW_STEP_FINDING,
  REVIEW_STEP_READING,
  REVIEW_TURN_LIMIT_ERROR,
} from '../constants.js'

const NIT_SEVERITY = 'nit'
const MISSING_LINE = Number.MAX_SAFE_INTEGER

export async function runReview(trigger, { logger = console, reviewerLogin = null, signal, review = null } = {}) {
  const { repoFullName, prNumber, headSha, dedupeKey } = trigger
  const record = createReviewRecord(review, { repoFullName, logger })
  logger.log(`[review] Reviewing ${dedupeKey} (${trigger.kind})`)

  let workspace = null
  let reviewedSha = headSha

  const eyesId = await addEyes(repoFullName, prNumber, logger)

  try {
    record.step(REVIEW_STEP_CODE)

    const pr = await getPullRequest(repoFullName, prNumber)
    await record.pullRequest(pr)

    if (pr.state !== 'open') {
      logger.log(`[review] Skipping ${dedupeKey}: PR is ${pr.state}`)
      await record.cancel(REVIEW_CANCELLED_PR_CLOSED)
      return
    }

    const current = refreshTrigger(trigger, pr)
    reviewedSha = current.headSha
    if (headSha !== PR_HEAD_PLACEHOLDER && current.headSha !== headSha) {
      logger.log(
        `[review] Head moved ${shortSha(headSha)} → ${shortSha(current.headSha)} on ${dedupeKey}; reviewing the current head`
      )
    }

    workspace = await acquireWorkspace(repoFullName, prNumber, logger)
    record.step(REVIEW_STEP_READING)

    const context = await loadPullRequestContext(current, { workspace, reviewerLogin, logger })
    const { files, classifiedFiles, changedFiles, rootPath, standards, spec, history, ciStatus } = context
    reviewedSha = context.trigger.headSha

    await record.threads(history?.reading, { reviewerLogin })

    const scope = {
      trigger: context.trigger,
      files: changedFiles,
      sharedContext: context.sharedContext,
      changes: history?.changes ?? null,
      rootPath,
      diffBaseSha: context.diffBaseSha,
      signal,
      progress: record,
      logger,
    }

    const guards = await buildReviewGuards(
      {
        pullRequest: { repoFullName, prNumber, title: current.title, body: current.body, baseRef: current.baseRef },
        files: changedFiles,
      },
      { logger }
    )

    signal?.throwIfAborted()

    const reviewerSuggestion = buildReviewerSuggestion(
      { trigger: current, pr: context.latestPr ?? pr, files: classifiedFiles, reviewerLogin },
      { logger }
    )
    const toolkit = await buildReviewToolkit({
      repoFullName,
      rootPath,
      overviewTools: [...guards.tools, reviewerSuggestion.tool],
    })
    record.step(REVIEW_STEP_FINDING)

    const team = await runReviewTeam({ ...scope, toolkit, standards, spec, history, ciStatus })
    const notReviewed = findUnreviewedFiles(changedFiles, team.reviewedPaths)

    record.unreviewed(notReviewed)
    signal?.throwIfAborted()

    record.step(REVIEW_STEP_CHECKING)

    const verification = await verifyFindings(team.candidates, { ...scope, toolkit })
    const findings = orderFindings(verification.findings)

    signal?.throwIfAborted()

    const coverage = {
      files: changedFiles,
      reviewedPaths: team.reviewedPaths,
      notReviewed,
      failedStandardsSearches: standards.failedSearches ?? [],
    }
    const placed = placeFindings(findings, files)
    const fixedThreads = selectFixedThreads(team.overview, history)
    const lowRisk = isLowRisk(team, findings, coverage)
    const { event, autoApprove } = decideAutoApprove({
      todayEvent: resolveEvent(team, lowRisk),
      lowRisk,
      guardChecks: guards.checks,
    })
    const review = {
      event,
      autoApprove,
      findings: placed,
      fixedThreads,
      output: { overview: team.overview, findings },
      passes: team.passes,
      verification: verification.stats,
      coverage,
      context: { trigger: current, history, headSha: reviewedSha, standards, spec, reviewerLogin },
    }

    const isStillRunning = await record.startPosting()

    if (!isStillRunning) {
      logStopped(dedupeKey, logger)
      record.abandon()
      return
    }

    const reviewers = event === REVIEW_EVENT_APPROVE ? null : reviewerSuggestion.read()
    const walkthrough = renderWalkthrough({ ...review, ciStatus, reviewerLogin, reviewers })
    await upsertWalkthrough({ repoFullName, prNumber, reviewerLogin, body: walkthrough }, { logger })

    signal?.throwIfAborted()

    const { posted, isInlineInBody } = await postReview(trigger, { review, reviewedSha, logger })

    const resolvedThreads = await resolveFixedThreads(
      { repoFullName, prNumber, headSha: reviewedSha, threads: fixedThreads },
      { logger, signal }
    )

    await record.checkedFixes(resolvedThreads, { headSha: reviewedSha })

    const delivered = { outcomes: verification.outcomes, placed, posted, isInlineInBody }
    await record.findings(() => describePostedFindings(trigger, delivered, logger))
    await record.done(describeResult({ review, posted, workspace, ciStatus, spec }))
    logger.log(`[review] Done ${dedupeKey}: ${event}, ${findings.length} finding(s)`)
  } catch (err) {
    if (signal?.aborted) {
      logStopped(dedupeKey, logger)
      record.abandon()
      return
    }

    const turnLimit = err.code === REVIEW_TURN_LIMIT_ERROR ? err.maxTurns : null
    const logCause = turnLimit ? ` hit the turn limit (${turnLimit} turns)` : ''
    logger.error(`[review] Failed ${dedupeKey}:${logCause}`, err)

    const isStillRunning = await record.fail(err)

    if (isStillRunning) await postReviewFailure({ ...trigger, headSha: reviewedSha }, { logger, turnLimit })
  } finally {
    await removeEyes(repoFullName, prNumber, eyesId, logger)
    await workspace?.release()
  }
}

function logStopped(dedupeKey, logger) {
  logger.log(`[review] Stopped ${dedupeKey}: it was cancelled or a newer request replaced it; posting nothing`)
}

async function describePostedFindings({ repoFullName, prNumber }, delivered, logger) {
  const { outcomes, placed, posted, isInlineInBody } = delivered
  const inline = isInlineInBody ? [] : placed.inline
  const links = await linkFindingThreads({ repoFullName, prNumber, reviewId: posted.id, inline }, { logger })

  return describeFindings({ outcomes, placed, isInlineInBody, links })
}

function describeResult({ review, posted, workspace, ciStatus, spec }) {
  const { overview, findings } = review.output

  return {
    headSha: review.context.headSha,
    isPrHead: workspace ? workspace.isPrHead : null,
    summary: overview?.walkthrough ?? null,
    risk: classifyMergeRisk(findings, review.coverage, review.passes).level.toLowerCase(),
    effort: overview ? effortLevel(overview.effort) : null,
    ciState: worstCheckState(ciStatus),
    standards: listStandardsPaths(review.context.standards),
    stories: spec.stories.filter(entry => entry.story || entry.epic).map(entry => entry.id),
    approved: review.event === REVIEW_EVENT_APPROVE,
    reviewUrl: posted.html_url ?? null,
  }
}

function worstCheckState(ciStatus) {
  const [worst] = ciStatus?.checks ?? []

  return worst?.state ?? null
}

async function postReview({ repoFullName, prNumber, dedupeKey }, { review, reviewedSha, logger }) {
  try {
    const posted = await createPullRequestReview(repoFullName, prNumber, {
      commitId: reviewedSha,
      body: renderReviewBody(review),
      event: review.event,
      comments: review.findings.inline.map(toReviewComment),
    })

    return { posted, isInlineInBody: false }
  } catch (err) {
    if (err.status !== 422) throw err
    logger.warn(`[review] Inline review rejected for ${dedupeKey} (${err.message}); retrying body-only`)
    const posted = await createPullRequestReview(repoFullName, prNumber, {
      commitId: reviewedSha,
      body: renderReviewBody({ ...review, isInlineInBody: true }),
      event: review.event,
    })

    return { posted, isInlineInBody: true }
  }
}

export async function postReviewFailure({ repoFullName, prNumber, headSha, dedupeKey }, { logger, turnLimit = null }) {
  try {
    await createIssueComment(repoFullName, prNumber, buildFailureComment(headSha, turnLimit))
  } catch (commentErr) {
    logger.error(`[review] Could not post the failure comment for ${dedupeKey}:`, commentErr)
  }
}

function buildFailureComment(sha, turnLimit) {
  const cause = turnLimit
    ? ` It hit the turn limit (${turnLimit} turns): the PR may be too large for one review, \`REVIEW_MAX_TURNS\` can be raised.`
    : ''

  return `⚠️ Soporti could not complete the review of this PR (commit \`${shortSha(sha)}\`).${cause} Re-request the review (or re-add the label) to retry.`
}

async function addEyes(repoFullName, prNumber, logger) {
  try {
    const reaction = await createIssueReaction(repoFullName, prNumber, 'eyes')
    return reaction?.id ?? null
  } catch (err) {
    logger.warn(`[review] Could not add the eyes reaction on ${repoFullName}#${prNumber} (${err.message})`)
    return null
  }
}

async function removeEyes(repoFullName, prNumber, reactionId, logger) {
  if (!reactionId) return
  try {
    await deleteIssueReaction(repoFullName, prNumber, reactionId)
  } catch (err) {
    logger.warn(`[review] Could not remove the eyes reaction on ${repoFullName}#${prNumber} (${err.message})`)
  }
}

function isLowRisk({ candidates, passes }, findings, { notReviewed, failedStandardsSearches }) {
  const hasBlocking = [...candidates, ...findings].some(finding => REVIEW_BLOCKING_SEVERITIES.has(finding.severity))
  const hasCutShortPass = passes.some(pass => pass.status === REVIEW_PASS_FAILED || pass.wrappedUp)

  return !hasBlocking && !hasCutShortPass && notReviewed.length === 0 && failedStandardsSearches.length === 0
}

function resolveEvent({ overview }, lowRisk) {
  return overview?.verdict === 'approve' && lowRisk ? REVIEW_EVENT_APPROVE : REVIEW_EVENT_COMMENT
}

function orderFindings(findings) {
  return [...findings].sort(
    (a, b) =>
      REVIEW_SEVERITIES.indexOf(a.severity) - REVIEW_SEVERITIES.indexOf(b.severity) ||
      a.path.localeCompare(b.path) ||
      (a.line ?? MISSING_LINE) - (b.line ?? MISSING_LINE)
  )
}

function placeFindings(findings, files) {
  const nits = findings.filter(finding => finding.severity === NIT_SEVERITY)
  const actionable = findings.filter(finding => finding.severity !== NIT_SEVERITY)
  const { anchored, unanchored } = partitionFindings(actionable, files)

  return { inline: anchored, outside: unanchored, nits }
}

function toReviewComment(finding) {
  const comment = { path: finding.path, line: finding.line, side: 'RIGHT', body: renderInlineComment(finding) }
  if (finding.anchorStartLine === null) return comment

  return { ...comment, start_line: finding.anchorStartLine, start_side: 'RIGHT' }
}

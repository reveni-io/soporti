import { redactSecrets } from './output-guard.js'
import { capReviewFindings } from './render.js'
import {
  REVIEW_FINDING_CUT,
  REVIEW_FINDING_DROPPED,
  REVIEW_FINDING_INLINE_IN_BODY,
  REVIEW_FINDING_NITPICK,
  REVIEW_FINDING_OUTSIDE_DIFF,
  REVIEW_FINDING_THREAD,
} from '../constants.js'

export function describeFindings({ outcomes, placed, isInlineInBody }) {
  const locate = createLocator(placed, isInlineInBody)

  return outcomes.map(outcome => {
    return describeFinding(outcome, outcome.finding ? locate(outcome.finding) : REVIEW_FINDING_DROPPED)
  })
}

function createLocator(placed, isInlineInBody) {
  const shown = capReviewFindings(placed)
  const textPlacements = new Map([
    ...placeEach(placed.outside, shown.outside.shown, REVIEW_FINDING_OUTSIDE_DIFF),
    ...placeEach(placed.nits, shown.nits.shown, REVIEW_FINDING_NITPICK),
  ])
  const unclaimed = [...placed.inline]

  return function locate(finding) {
    if (textPlacements.has(finding)) return textPlacements.get(finding)

    if (!isInlineInBody) return REVIEW_FINDING_THREAD

    const posted = claimPostedCopy(unclaimed, finding)

    return shown.inline.shown.includes(posted) ? REVIEW_FINDING_INLINE_IN_BODY : REVIEW_FINDING_CUT
  }
}

function placeEach(findings, shown, placement) {
  return findings.map(finding => [finding, shown.includes(finding) ? placement : REVIEW_FINDING_CUT])
}

function claimPostedCopy(unclaimed, finding) {
  const index = unclaimed.findIndex(copy => Object.keys(finding).every(key => copy[key] === finding[key]))

  return unclaimed.splice(index, 1)[0]
}

function describeFinding({ proposed, finding, votes, dropReason }, placement) {
  const text = finding ?? proposed

  return {
    proposedSeverity: proposed.severity,
    finalSeverity: finding?.severity ?? null,
    category: proposed.category,
    lens: proposed.lens,
    path: redactSecrets(proposed.path),
    startLine: proposed.startLine,
    line: proposed.line,
    title: redactSecrets(text.title),
    body: redactSecrets(text.body),
    suggestion: redactSecrets(text.suggestion),
    fixPrompt: redactSecrets(text.fixPrompt),
    evidence: redactSecrets(finding?.evidence) ?? null,
    placement,
    dropReason,
    checks: votes.map(describeCheck),
  }
}

function describeCheck({ focus, verdict, severity, checked, suggestionValid, evidence }) {
  return { focus, verdict, severity, checked, suggestionValid, evidence: redactSecrets(evidence) }
}

import { asc, eq } from 'drizzle-orm'
import { getDb } from './index.js'
import { prReviewFindings } from './schema.js'
import { ballotOf, hasMajority } from '../review/ballots.js'
import {
  REVIEW_BALLOT_DROP,
  REVIEW_BALLOT_KEEP,
  REVIEW_DROP_DUPLICATE,
  REVIEW_DROP_OVER_LIMIT,
  REVIEW_DROP_REJECTED,
  REVIEW_FINDING_CUT,
  REVIEW_FINDING_DROPPED,
  REVIEW_FINDING_INLINE_IN_BODY,
  REVIEW_FINDING_NITPICK,
  REVIEW_FINDING_OUTSIDE_DIFF,
  REVIEW_FINDING_THREAD,
  REVIEW_PASS_COMPLETED,
  REVIEW_PUBLISHED_PLACEMENTS,
  REVIEW_STATUS_DONE,
} from '../constants.js'

const NO_MAJORITY = 'no_majority'
const CODE_FROM_PULL_REQUEST = 'pull_request'
const CODE_FROM_DEFAULT_BRANCH = 'default_branch'
const CODE_FROM_DIFF = 'diff'
const NOT_FINISHED = { result: null, gaps: null, postedByPass: null }

const RESULT_FINDING_COLUMNS = {
  id: prReviewFindings.id,
  title: prReviewFindings.title,
  path: prReviewFindings.path,
  line: prReviewFindings.line,
  lens: prReviewFindings.lens,
  passPosition: prReviewFindings.passPosition,
  proposedSeverity: prReviewFindings.proposedSeverity,
  placement: prReviewFindings.placement,
  dropReason: prReviewFindings.dropReason,
  checks: prReviewFindings.checks,
}

function listFindingsOf(reviewId) {
  return getDb()
    .select(RESULT_FINDING_COLUMNS)
    .from(prReviewFindings)
    .where(eq(prReviewFindings.reviewId, reviewId))
    .orderBy(asc(prReviewFindings.id))
}

function sumProposed(passes) {
  return passes
    .filter(pass => pass.status === REVIEW_PASS_COMPLETED)
    .reduce((sum, pass) => sum + (pass.proposed ?? 0), 0)
}

function isKept(review, findings) {
  return !review.recovered && findings.length === sumProposed(review.passes)
}

function countPlaced(findings, placement) {
  return findings.filter(finding => finding.placement === placement).length
}

function describeVotes(checks) {
  const against = checks.filter(check => ballotOf(check) === REVIEW_BALLOT_DROP)

  return {
    inFavour: checks.filter(check => ballotOf(check) === REVIEW_BALLOT_KEEP).length,
    voters: checks.length,
    decisive: hasMajority(against.length, checks.length) ? against[0] : null,
  }
}

function describeDiscardReason(dropReason, decisive) {
  if (dropReason === REVIEW_DROP_DUPLICATE) return REVIEW_DROP_DUPLICATE

  return decisive ? REVIEW_DROP_REJECTED : NO_MAJORITY
}

function describeDiscarded({ id, title, path, line, lens, dropReason, checks }) {
  const { inFavour, voters, decisive } = describeVotes(checks)

  return {
    id,
    title,
    path,
    line,
    lens,
    reason: describeDiscardReason(dropReason, decisive),
    explanation: decisive?.evidence || null,
    inFavour,
    voters,
  }
}

function describeUnchecked({ id, title, path, line, lens, proposedSeverity }) {
  return { id, title, path, line, lens, severity: proposedSeverity }
}

function describeResult(findings) {
  const dropped = findings.filter(finding => finding.placement === REVIEW_FINDING_DROPPED)
  const isOverLimit = finding => finding.dropReason === REVIEW_DROP_OVER_LIMIT

  return {
    isKept: true,
    proposed: findings.length,
    inDiff: countPlaced(findings, REVIEW_FINDING_THREAD),
    nits: countPlaced(findings, REVIEW_FINDING_NITPICK),
    outside: countPlaced(findings, REVIEW_FINDING_OUTSIDE_DIFF),
    inBody: countPlaced(findings, REVIEW_FINDING_INLINE_IN_BODY),
    cut: countPlaced(findings, REVIEW_FINDING_CUT),
    discarded: dropped.filter(finding => !isOverLimit(finding)).map(describeDiscarded),
    unchecked: dropped.filter(isOverLimit).map(describeUnchecked),
  }
}

function countPostedByPass(passes, findings) {
  if (findings.some(finding => finding.passPosition === null)) return null

  const posted = findings.filter(finding => REVIEW_PUBLISHED_PLACEMENTS.includes(finding.placement))

  return passes.map((_pass, position) => posted.filter(finding => finding.passPosition === position).length)
}

function describeCodeSource({ isPrHead, recovered, notReviewed }) {
  if (recovered || notReviewed === null) return null
  if (isPrHead === null) return CODE_FROM_DIFF

  return isPrHead ? CODE_FROM_PULL_REQUEST : CODE_FROM_DEFAULT_BRANCH
}

export async function findReviewOutcome(review) {
  if (review.status !== REVIEW_STATUS_DONE) return NOT_FINISHED

  const findings = await listFindingsOf(review.id)
  const gaps = { codeSource: describeCodeSource(review), notReviewed: review.notReviewed }

  if (!isKept(review, findings)) {
    return { result: { isKept: false, isRecovered: review.recovered }, gaps, postedByPass: null }
  }

  return { result: describeResult(findings), gaps, postedByPass: countPostedByPass(review.passes, findings) }
}

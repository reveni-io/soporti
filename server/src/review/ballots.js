import {
  REVIEW_BALLOT_DROP,
  REVIEW_BALLOT_KEEP,
  REVIEW_BALLOT_UNCHECKED,
  REVIEW_VERDICT_DUPLICATE,
  REVIEW_VERDICT_PRE_EXISTING,
  REVIEW_VERDICT_REFUTED,
} from '../constants.js'

const DROPPED_VERDICTS = new Set([REVIEW_VERDICT_REFUTED, REVIEW_VERDICT_PRE_EXISTING])

export function ballotOf({ verdict, checked }) {
  if (DROPPED_VERDICTS.has(verdict)) return REVIEW_BALLOT_DROP
  if (verdict === REVIEW_VERDICT_DUPLICATE) return REVIEW_VERDICT_DUPLICATE

  return checked ? REVIEW_BALLOT_KEEP : REVIEW_BALLOT_UNCHECKED
}

export function hasMajority(votes, voters) {
  return votes > voters / 2
}

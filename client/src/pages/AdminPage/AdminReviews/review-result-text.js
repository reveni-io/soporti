import { describeLocation } from './finding-text.js'
import { lensName } from './review-page-text.js'

const LIST_FORMAT = new Intl.ListFormat('en', { type: 'conjunction' })
const REASON_DUPLICATE = 'duplicate'
const REASON_REJECTED = 'rejected'
const DUPLICATE_TEXT = 'It repeats another finding of this review.'
const NO_MAJORITY_TEXT = 'No majority of the checks backed it.'
const REJECTED_TEXT = 'Most of the checks found it wrong.'
const RECOVERED_TEXT =
  'This review was recovered from GitHub, which only shows what it posted, so Soporti does not know what it discarded.'
const NOT_KEPT_TEXT = 'Soporti did not keep what this review proposed and discarded, so it cannot tell them here.'

function plural(count, one, many) {
  return count === 1 ? `${count} ${one}` : `${count} ${many}`
}

function describeInText({ nits, outside, inBody }) {
  const parts = [
    nits > 0 && plural(nits, 'nit', 'nits'),
    outside > 0 && `${outside} outside the changes`,
    inBody > 0 && `${inBody} GitHub would not place on a line`,
  ].filter(Boolean)

  return parts.length ? LIST_FORMAT.format(parts) : 'no nits and nothing outside the changes'
}

function describeDiscardedHint(discarded) {
  const voters = new Set(discarded.map(finding => finding.voters))
  const isAllRejected = discarded.every(finding => finding.reason === REASON_REJECTED)

  if (discarded.length === 0) return 'the checks backed every finding they checked'
  if (!isAllRejected || voters.size > 1) return 'the checks did not back them'

  const [count] = voters

  return `at least ${Math.floor(count / 2) + 1} of ${count} checks said no`
}

export function describeResultTiles(result, passCount) {
  const inText = result.nits + result.outside + result.inBody
  const tiles = [
    { key: 'proposed', label: 'Proposed', value: result.proposed, hint: `by ${plural(passCount, 'pass', 'passes')}` },
    {
      key: 'discarded',
      label: 'Discarded',
      value: result.discarded.length,
      hint: describeDiscardedHint(result.discarded),
    },
    result.unchecked.length > 0 && {
      key: 'unchecked',
      label: 'Not checked',
      value: result.unchecked.length,
      hint: 'over the limit of checks, left out',
    },
    result.cut > 0 && {
      key: 'cut',
      label: 'Did not fit',
      value: result.cut,
      hint: 'passed the checks, but the review text was full',
    },
    { key: 'in-diff', label: 'In the diff', value: result.inDiff, hint: 'each with its own thread' },
    { key: 'in-text', label: 'In the review text', value: inText, hint: describeInText(result) },
  ]

  return tiles.filter(Boolean)
}

export function describeNotKept(result) {
  return result.isRecovered ? RECOVERED_TEXT : NOT_KEPT_TEXT
}

export function describeDiscardReason({ reason, explanation }) {
  if (reason === REASON_DUPLICATE) return DUPLICATE_TEXT
  if (reason === REASON_REJECTED) return explanation ?? REJECTED_TEXT

  return NO_MAJORITY_TEXT
}

export function describeInFavour({ inFavour, voters }) {
  if (voters === 0) return 'No check answered'

  return `${inFavour} of ${voters}`
}

export function describeFindingPlace(finding) {
  return { location: describeLocation(finding), lens: lensName(finding.lens) }
}

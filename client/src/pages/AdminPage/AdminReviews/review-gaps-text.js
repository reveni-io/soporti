import {
  REVIEW_CODE_FROM_DEFAULT_BRANCH,
  REVIEW_CODE_FROM_DIFF,
  REVIEW_LENS_STANDARDS,
  REVIEW_PASS_FAILED,
  REVIEW_STATUS_DONE,
} from '../../../constants.js'
import { describePassName, hasFixedTarget, namedFolders } from './review-page-text.js'
import { countFiles, isPullRequestClosed } from './review-text.js'

const MAX_LISTED_FILES = 5
const COUNT_WORDS = ['One thing', 'Two things', 'Three things', 'Four things', 'Five things']
const CODE_SOURCE_TEXTS = {
  [REVIEW_CODE_FROM_DEFAULT_BRANCH]:
    'The pull request could not be downloaded. Soporti worked with the diff and the default branch.',
  [REVIEW_CODE_FROM_DIFF]: 'Soporti had no copy of the repository and worked with the diff alone.',
}

function text(value) {
  return { text: value, isMono: false }
}

function mono(value) {
  return { text: value, isMono: true }
}

function joinMono(values, separator) {
  return values.flatMap((value, index) => (index ? [text(separator), mono(value)] : [mono(value)]))
}

function verbFor(count) {
  return count === 1 ? 'was' : 'were'
}

function isWrappedUp(pass) {
  return pass.wrappedUp === true
}

function isFailed(pass) {
  return pass.status === REVIEW_PASS_FAILED
}

function describeScope(paths, outcome) {
  if (!paths?.length) return [text(` The pull request was ${outcome}.`)]

  const folders = namedFolders(paths)
  const where = folders.length ? [text(' in '), ...joinMono(folders, ' and ')] : []

  return [text(` ${countFiles(paths.length)}`), ...where, text(` ${verbFor(paths.length)} ${outcome}.`)]
}

function describePassGap(pass, position) {
  const name = pass.parts ? `${describePassName(pass)},` : describePassName(pass)
  const [lead, outcome] = isFailed(pass)
    ? [`${name} failed.`, 'not reviewed for it']
    : [`${name} ran out of turns.`, 'not fully reviewed']
  const scope = hasFixedTarget(pass.lens) ? [] : describeScope(pass.paths, outcome)

  return { key: `pass-${position}`, parts: [text(lead), ...scope] }
}

function describeStandardsGaps(passes) {
  const failed = passes.filter(isFailed).length
  const wrappedUp = passes.filter(isWrappedUp).length

  return [
    failed > 0 && { key: 'standards-failed', parts: [text(`The standards check failed on ${countFiles(failed)}.`)] },
    wrappedUp > 0 && {
      key: 'standards-turns',
      parts: [text(`The standards check ran out of turns on ${countFiles(wrappedUp)}.`)],
    },
  ]
}

function describeNotReviewed(paths) {
  if (!paths?.length) return null

  const listed = paths.slice(0, MAX_LISTED_FILES)
  const more = paths.length - listed.length
  const rest = more > 0 ? ` and ${more} more.` : '.'

  return {
    key: 'not-reviewed',
    parts: [
      text(`${countFiles(paths.length)} ${verbFor(paths.length)} not reviewed by any pass: `),
      ...joinMono(listed, ', '),
      text(rest),
    ],
  }
}

function describeCodeSource(codeSource) {
  const sentence = CODE_SOURCE_TEXTS[codeSource]

  return sentence ? { key: 'code-source', parts: [text(sentence)] } : null
}

function describeTitle(count) {
  const things = COUNT_WORDS[count - 1] ?? `${count} things`

  return `${things} ${verbFor(count)} left out`
}

export function describeGaps(review) {
  if (review.status !== REVIEW_STATUS_DONE || !review.gaps) return null

  const isGap = pass => isFailed(pass) || isWrappedUp(pass)
  const passes = review.passes.map((pass, position) => ({ pass, position })).filter(({ pass }) => isGap(pass))
  const standards = passes.filter(({ pass }) => pass.lens === REVIEW_LENS_STANDARDS).map(({ pass }) => pass)
  const others = passes.filter(({ pass }) => pass.lens !== REVIEW_LENS_STANDARDS)
  const items = [
    ...others.map(({ pass, position }) => describePassGap(pass, position)),
    ...describeStandardsGaps(standards),
    describeNotReviewed(review.gaps.notReviewed),
    describeCodeSource(review.gaps.codeSource),
  ].filter(Boolean)

  if (items.length === 0) return null

  return { title: describeTitle(items.length), items }
}

export function canReviewAgain(review, activity) {
  const isSamePullRequest = job => job.repoFullName === review.repoFullName && job.prNumber === review.prNumber

  if (isPullRequestClosed(review)) return false

  return ![...activity.running, ...activity.waiting].some(isSamePullRequest)
}

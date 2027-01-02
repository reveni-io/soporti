import {
  REVIEW_LENS_STANDARDS,
  REVIEW_PASS_FAILED,
  REVIEW_STATUS_CANCELLED,
  REVIEW_STATUS_DONE,
  REVIEW_STATUS_FAILED,
  REVIEW_STATUS_QUEUED,
  REVIEW_STATUS_RUNNING,
  REVIEW_STEP_FINDING,
  REVIEW_STEP_STATE_NEXT,
  REVIEW_STEP_STATE_WAS,
  REVIEW_STEPS,
} from '../../../constants.js'
import {
  countFiles,
  describeCancel,
  describeFailure,
  describePlace,
  describeRestart,
  isUnfinished,
  stepIndex,
} from './review-text.js'
import { describeAgo, formatPreciseDuration, formatPreciseElapsed } from './review-time.js'

const OVERVIEW_LENS = 'overview'
const SPEC_LENS = 'spec'
const PASS_WAITING = 'waiting'
const PASS_RUNNING = 'running'
const PASS_COMPLETED = 'completed'
const MAX_NAMED_FOLDERS = 2
const NUMBER_FORMAT = new Intl.NumberFormat('en-US')
const NO_STEP_INDEX = -1
const WAITING_AFTER_UPDATE =
  'Soporti was updated in the middle of this review, so it waits to start again. Nothing was lost.'

const STEP_NOW = 'now'
const STEP_STOPPED = 'stopped'

const LENS_NAMES = {
  [OVERVIEW_LENS]: 'Overview',
  correctness: 'Correctness',
  security: 'Security',
  [SPEC_LENS]: 'Spec',
  [REVIEW_LENS_STANDARDS]: 'Standards',
}

const FIXED_TARGETS = {
  [OVERVIEW_LENS]: 'Summary, risk and effort',
  [SPEC_LENS]: 'The story or epic it links to',
  [REVIEW_LENS_STANDARDS]: 'Each file on its own',
}

export function describeSize({ changedFiles, additions, deletions }) {
  if (changedFiles == null) return null

  const files = changedFiles === 1 ? '1 file' : `${NUMBER_FORMAT.format(changedFiles)} files`

  if (additions == null || deletions == null) return files

  return `${files}, +${NUMBER_FORMAT.format(additions)} −${NUMBER_FORMAT.format(deletions)}`
}

function describeQueuedOutcome(review, { waiting }) {
  if (review.restarts > 0) return WAITING_AFTER_UPDATE

  const job = waiting.find(entry => entry.reviewId === review.id)

  return job ? `Waiting its turn: ${describePlace(job.position).toLowerCase()}.` : 'Waiting its turn.'
}

function describeRunningOutcome(review) {
  return review.restarts > 0 ? describeRestart(review.startedAt) : null
}

function describeDoneOutcome(review, { now }) {
  const finished = `Finished ${describeAgo(review.finishedAt, now)}.`

  return review.approved ? `${finished} It approved the pull request.` : finished
}

function describeFailedOutcome(review, { now }) {
  return `Failed ${describeAgo(review.finishedAt, now)}. ${describeFailure(review.reason)}.`
}

function describeCancelledOutcome(review, { now }) {
  const reason = describeCancel(review)
  const cancelled = `Cancelled ${describeAgo(review.finishedAt ?? review.requestedAt, now)}.`

  return [cancelled, reason && `${reason}.`, 'Nothing was posted on GitHub.'].filter(Boolean).join(' ')
}

const OUTCOMES = {
  [REVIEW_STATUS_QUEUED]: describeQueuedOutcome,
  [REVIEW_STATUS_RUNNING]: describeRunningOutcome,
  [REVIEW_STATUS_DONE]: describeDoneOutcome,
  [REVIEW_STATUS_FAILED]: describeFailedOutcome,
  [REVIEW_STATUS_CANCELLED]: describeCancelledOutcome,
}

export function describeOutcome(review, context) {
  return OUTCOMES[review.status]?.(review, context) ?? null
}

export function describeOutcomeLine(review, { outcome, notice }) {
  if (notice?.isDone) return { text: notice.text, hasLink: false }

  const text = [notice?.text, outcome].filter(Boolean).join(' ')

  return { text, hasLink: review.status === REVIEW_STATUS_DONE && Boolean(review.reviewUrl) }
}

function currentStepIndex(review) {
  if (review.status === REVIEW_STATUS_DONE) return REVIEW_STEPS.length
  if (review.status === REVIEW_STATUS_QUEUED || !review.startedAt) return NO_STEP_INDEX

  return Math.max(stepIndex(review.step), 0)
}

export function stepStates(review) {
  const current = currentStepIndex(review)
  const currentState = isUnfinished(review) ? STEP_NOW : STEP_STOPPED

  return REVIEW_STEPS.map((step, index) => {
    if (index < current) return { ...step, state: REVIEW_STEP_STATE_WAS }

    return { ...step, state: index === current ? currentState : REVIEW_STEP_STATE_NEXT }
  })
}

function commonFolder(paths) {
  const [first, ...rest] = paths.map(path => path.split('/').slice(0, -1))
  const sharedLength = first.findIndex((segment, index) => rest.some(folders => folders[index] !== segment))

  return (sharedLength === -1 ? first : first.slice(0, sharedLength)).join('/')
}

export function namedFolders(paths) {
  if (paths.some(path => !path.includes('/'))) return []

  const folder = commonFolder(paths)

  if (folder) return [folder]

  const tops = [...new Set(paths.map(path => path.split('/')[0]))]

  return tops.length <= MAX_NAMED_FOLDERS ? tops : []
}

function describeAllFiles(changedFiles) {
  if (changedFiles == null) return 'All the files'

  return changedFiles === 1 ? 'The only file' : `All ${changedFiles} files`
}

function describeTarget(pass, changedFiles) {
  if (FIXED_TARGETS[pass.lens]) return { text: FIXED_TARGETS[pass.lens], folders: [] }
  if (!pass.paths?.length) return { text: describeAllFiles(changedFiles), folders: [] }

  const files = countFiles(pass.paths.length)

  return { text: files, folders: namedFolders(pass.paths) }
}

export function lensName(lens) {
  return LENS_NAMES[lens] ?? lens
}

export function hasFixedTarget(lens) {
  return Boolean(FIXED_TARGETS[lens])
}

export function describePassName(pass) {
  const name = lensName(pass.lens)

  return pass.parts ? `${name}, part ${pass.part} of ${pass.parts}` : name
}

function describeSingleStatus(pass, { review, now }) {
  if (pass.status === PASS_COMPLETED) return { text: `Done in ${formatPreciseDuration(pass.durationMs)}` }
  if (pass.status === REVIEW_PASS_FAILED) return { text: `Failed after ${formatPreciseDuration(pass.durationMs)}` }
  if (pass.status === PASS_WAITING) return { text: isUnfinished(review) ? 'Waiting' : 'Not started', isMuted: true }
  if (isUnfinished(review)) return { text: `Running, ${formatPreciseElapsed(pass.startedAt, now)}`, isLive: true }

  return { text: `Stopped at ${formatPreciseElapsed(pass.startedAt, review.finishedAt)}`, isMuted: true }
}

function isSettled(pass) {
  return pass.status === PASS_COMPLETED || pass.status === REVIEW_PASS_FAILED
}

function describeGroupDone(total, failed) {
  const done = `Done, ${countFiles(total)}`

  return failed ? { text: `${done}, ${failed} failed` } : { text: done }
}

function describeGroupStatus(passes, { review }) {
  const settled = passes.filter(isSettled).length
  const failed = passes.filter(pass => pass.status === REVIEW_PASS_FAILED).length
  const files = `${settled} of ${countFiles(passes.length)}`
  const isRunning = passes.some(pass => pass.status === PASS_RUNNING)

  if (settled === passes.length) return describeGroupDone(passes.length, failed)
  if (!isUnfinished(review)) return { text: `Stopped at ${files}`, isMuted: true }
  if (isRunning) return { text: `Running, ${files}`, isLive: true }

  return { text: settled ? `Waiting, ${files} done` : 'Waiting', isMuted: true }
}

function sumFound(passes) {
  const counted = passes.filter(pass => pass.status === PASS_COMPLETED && pass.proposed != null)

  return counted.length ? counted.reduce((sum, pass) => sum + pass.proposed, 0) : null
}

function describeSinglePass(pass, position, context) {
  return {
    key: `${pass.lens}-${position}`,
    name: describePassName(pass),
    target: describeTarget(pass, context.changedFiles),
    status: describeSingleStatus(pass, context),
    found: pass.lens === OVERVIEW_LENS ? null : sumFound([pass]),
  }
}

function describeStandards(passes, context) {
  return {
    key: REVIEW_LENS_STANDARDS,
    name: LENS_NAMES[REVIEW_LENS_STANDARDS],
    target: describeTarget({ lens: REVIEW_LENS_STANDARDS }),
    status: describeGroupStatus(passes, context),
    found: sumFound(passes),
  }
}

export function passesOf(review) {
  return review.status === REVIEW_STATUS_QUEUED ? [] : review.passes
}

function groupPassRows(review, { single, standards }) {
  const passes = passesOf(review)
  const standardsPasses = passes.filter(pass => pass.lens === REVIEW_LENS_STANDARDS)
  const rows = passes
    .map((pass, position) => ({ pass, position }))
    .filter(({ pass }) => pass.lens !== REVIEW_LENS_STANDARDS)
    .map(({ pass, position }) => single(pass, position))

  return standardsPasses.length ? [...rows, standards(standardsPasses)] : rows
}

export function describePassRows(review, now) {
  const context = { review, now, changedFiles: review.changedFiles }

  return groupPassRows(review, {
    single: (pass, position) => describeSinglePass(pass, position, context),
    standards: passes => describeStandards(passes, context),
  })
}

function describeTook(pass, context) {
  if (pass.status === PASS_COMPLETED) return formatPreciseDuration(pass.durationMs)

  return describeSingleStatus(pass, context).text
}

function sumPosted(passes) {
  if (passes.some(pass => pass.posted == null)) return null

  return passes.reduce((sum, pass) => sum + pass.posted, 0)
}

function describeFinishedPass(pass, position, context) {
  const isOverview = pass.lens === OVERVIEW_LENS

  return {
    key: `${pass.lens}-${position}`,
    name: describePassName(pass),
    target: describeTarget(pass, context.changedFiles),
    took: describeTook(pass, context),
    proposed: isOverview ? null : sumFound([pass]),
    posted: isOverview ? null : sumPosted([pass]),
  }
}

function describeStandardsTook(passes) {
  const settled = passes.filter(isSettled)
  const failed = passes.filter(pass => pass.status === REVIEW_PASS_FAILED).length

  if (settled.length === 0) return 'Not started'

  const averageMs = settled.reduce((sum, pass) => sum + pass.durationMs, 0) / settled.length
  const took = `${formatPreciseDuration(averageMs)} per file`

  return failed ? `${took}, ${failed} failed` : took
}

function describeFinishedStandards(passes) {
  return {
    key: REVIEW_LENS_STANDARDS,
    name: LENS_NAMES[REVIEW_LENS_STANDARDS],
    target: { text: `${countFiles(passes.length)}, each on its own`, folders: [] },
    took: describeStandardsTook(passes),
    proposed: sumFound(passes),
    posted: sumPosted(passes),
  }
}

export function describeFinishedPassRows(review) {
  const context = { review, now: review.finishedAt, changedFiles: review.changedFiles }

  return groupPassRows(review, {
    single: (pass, position) => describeFinishedPass(pass, position, context),
    standards: describeFinishedStandards,
  })
}

export function describeNoPasses(review) {
  if (isUnfinished(review)) return 'The passes start once Soporti has read the pull request.'
  if (review.status === REVIEW_STATUS_DONE) return 'No passes were recorded for this review.'

  return 'It stopped before looking for problems.'
}

export function describePassesDone(passes) {
  return `${passes.filter(isSettled).length} of ${passes.length} passes done`
}

function isStillLooking(review) {
  if (review.status === REVIEW_STATUS_QUEUED) return true

  return isUnfinished(review) && stepIndex(review.step) <= stepIndex(REVIEW_STEP_FINDING)
}

export function describeFound(review) {
  const found = sumFound(passesOf(review).filter(pass => pass.lens !== OVERVIEW_LENS)) ?? 0
  const problems = found === 1 ? '1 possible problem' : `${found} possible problems`

  return isStillLooking(review) ? `${problems} so far, still to be checked` : `${problems} found`
}

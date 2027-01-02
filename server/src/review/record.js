import { completeRunningReview, updateRunningReview, updateStoredPullRequest } from '../db/pr-reviews.js'
import { saveCheckedFixes, saveReviewFindings } from '../db/pr-review-findings.js'
import { createThrottledWriter } from '../progress/throttled-writer.js'
import { sumUsage } from '../llm/usage.js'
import { redactSecrets } from './output-guard.js'
import { countCommitsSince } from './pr-changes.js'
import { saveFindingThreads } from './thread-reading.js'
import {
  REVIEW_FAILURE_GITHUB,
  REVIEW_FAILURE_MODEL,
  REVIEW_FAILURE_OTHER,
  REVIEW_FAILURE_TURN_LIMIT,
  REVIEW_OUTPUT_ERROR,
  REVIEW_PASS_RUNNING,
  REVIEW_PASS_WAITING,
  REVIEW_STATUS_CANCELLED,
  REVIEW_STATUS_DONE,
  REVIEW_STATUS_FAILED,
  REVIEW_STEP_CHECKING,
  REVIEW_STEP_FINDING,
  REVIEW_STEP_POSTING,
  REVIEW_TURN_LIMIT_ERROR,
} from '../constants.js'

const WRITE_INTERVAL_MS = 1000
const GITHUB_ERROR_NAME = 'HttpError'
const MODEL_STEPS = new Set([REVIEW_STEP_FINDING, REVIEW_STEP_CHECKING])

function classifyFailure(err, step) {
  if (err?.code === REVIEW_TURN_LIMIT_ERROR) return REVIEW_FAILURE_TURN_LIMIT
  if (err?.name === GITHUB_ERROR_NAME) return REVIEW_FAILURE_GITHUB
  if (err?.code === REVIEW_OUTPUT_ERROR) return REVIEW_FAILURE_OTHER
  if (MODEL_STEPS.has(step)) return REVIEW_FAILURE_MODEL

  return REVIEW_FAILURE_OTHER
}

function toIso(ms) {
  return new Date(ms).toISOString()
}

function describeUsage(usage) {
  return {
    inputTokens: usage?.inputTokens ?? 0,
    outputTokens: usage?.outputTokens ?? 0,
    cachedInputTokens: usage?.cachedInputTokens ?? 0,
    cacheWriteTokens: usage?.cacheWriteTokens ?? 0,
  }
}

export function createReviewRecord(review, { repoFullName = null, logger = console } = {}) {
  const state = {
    step: null,
    stepStartedMs: null,
    steps: [],
    passes: [],
    checksDone: 0,
    checksTotal: 0,
    notReviewed: null,
  }
  const spent = { model: null, usage: null }
  const stored = { pullRequestId: null }

  function snapshot() {
    const { step, steps, passes, checksDone, checksTotal, notReviewed } = state

    return {
      step,
      steps,
      passes,
      checksDone,
      checksTotal,
      notReviewed,
      model: spent.model,
      ...describeUsage(spent.usage),
    }
  }

  async function trySaving(what, write) {
    try {
      return await write()
    } catch (err) {
      logger.error(`[review] Failed to save ${what} of review ${review.id}:`, err)
      return null
    }
  }

  function saveProgress() {
    return trySaving('the progress', () => updateRunningReview(review, snapshot()))
  }

  const writer = createThrottledWriter(saveProgress, { intervalMs: WRITE_INTERVAL_MS })

  function changed() {
    if (review) writer.schedule()
  }

  function closeStep() {
    if (state.stepStartedMs === null) return

    const durationMs = Date.now() - state.stepStartedMs

    state.steps = state.steps.map((entry, index) => {
      if (index !== state.steps.length - 1) return entry

      return { ...entry, durationMs }
    })
    state.stepStartedMs = null
  }

  function step(name) {
    closeStep()
    state.step = name
    state.stepStartedMs = Date.now()
    state.steps = [...state.steps, { name, startedAt: toIso(state.stepStartedMs), durationMs: null }]
    changed()
  }

  async function startPosting() {
    step(REVIEW_STEP_POSTING)

    if (!review) return true

    await writer.close()

    const isRunning = await trySaving('the posting step', () => updateRunningReview(review, snapshot()))

    return isRunning !== false
  }

  function updatePass(position, fields) {
    state.passes = state.passes.map((entry, index) => (index === position ? { ...entry, ...fields } : entry))
    changed()
  }

  function planPasses(passes) {
    const waiting = { status: REVIEW_PASS_WAITING, startedAt: null, durationMs: null, proposed: null }

    state.passes = passes.map(pass => ({ ...pass, ...waiting }))
    changed()
  }

  function startPass(position) {
    const startedMs = Date.now()

    updatePass(position, { status: REVIEW_PASS_RUNNING, startedAt: toIso(startedMs) })

    return function endPass({ status, proposed, wrappedUp }) {
      updatePass(position, { status, proposed, wrappedUp, durationMs: Date.now() - startedMs })
    }
  }

  function unreviewed(paths) {
    state.notReviewed = paths.map(redactSecrets)
    changed()
  }

  function planChecks(total) {
    state.checksTotal = total
    state.checksDone = 0
    changed()
  }

  function checkDone() {
    state.checksDone += 1
    changed()
  }

  function addUsage({ modelId, usage }) {
    spent.model = modelId ?? spent.model
    spent.usage = sumUsage([spent.usage, usage])
    changed()
  }

  async function pullRequest(pr) {
    if (!review) return

    const saved = await trySaving('the pull request', () => updateStoredPullRequest(repoFullName, pr))

    stored.pullRequestId = saved?.id ?? null
  }

  async function threads(reading, { reviewerLogin }) {
    if (!review || !reading || !stored.pullRequestId) return

    await trySaving('the threads', () => saveFindingThreads(stored.pullRequestId, reading, { reviewerLogin }))
  }

  async function checkedFixes(threads, { headSha }) {
    if (!review) return

    await trySaving('the fixed findings', () => saveCheckedFixes(threads, { headSha }))
  }

  async function findings(describe) {
    if (!review) return

    await trySaving('the findings', async () => saveReviewFindings(review, await describe()))
  }

  async function finish(fields, write = updateRunningReview) {
    if (!review) return null

    writer.cancel()
    closeStep()

    return trySaving('the end', () => write(review, { ...snapshot(), ...fields, finishedAt: new Date() }))
  }

  async function done(result) {
    const fields = { ...result, summary: redactSecrets(result.summary), status: REVIEW_STATUS_DONE }
    const moved = await finish(fields, completeRunningReview)

    if (!moved?.headSha) return

    await trySaving('the new commits', () => countCommitsSince(repoFullName, moved))
  }

  async function fail(err) {
    const isRunning = await finish({ status: REVIEW_STATUS_FAILED, reason: classifyFailure(err, state.step) })

    return isRunning !== false
  }

  async function cancel(reason) {
    await finish({ status: REVIEW_STATUS_CANCELLED, reason })
  }

  function abandon() {
    writer.cancel()
  }

  return {
    step,
    startPosting,
    pullRequest,
    threads,
    planPasses,
    startPass,
    unreviewed,
    planChecks,
    checkDone,
    addUsage,
    checkedFixes,
    findings,
    done,
    fail,
    cancel,
    abandon,
  }
}

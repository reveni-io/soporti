import { getConfigValue, setConfigValue } from '../db/app-config.js'
import { getPullRequest, getRateLimits, searchReviewedPullRequests } from '../github/client.js'
import { getGithubToken } from '../github/settings.js'
import { recoverPullRequest } from './recovered-pull-request.js'

const PROGRESS_KEY = 'pr_review_recovery'
const RECOVERY_SINCE = new Date('2026-12-01T00:00:00Z')
const WINDOW_MS = 7 * 24 * 60 * 60_000
const PAUSE_BETWEEN_PULL_REQUESTS_MS = 2000
const RETRY_DELAY_MS = 10 * 60_000
const MAX_DEFERRED_ROUNDS = 18
const MAX_FAILURES = 3
const RATE_LIMIT_RESERVE = 1000
const RATE_LIMIT_MARGIN_MS = 5000
const UNREADABLE_STATUSES = new Set([404, 410, 451])
const COUNTS = [
  'pullRequests',
  'reviews',
  'completed',
  'findings',
  'skippedPullRequests',
  'skippedReviews',
  'skippedFindings',
]

let controller = null

function sleep(ms, signal) {
  if (signal.aborted) return Promise.reject(signal.reason)

  return new Promise((resolve, reject) => {
    function stop() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop)
      resolve()
    }, ms)

    signal.addEventListener('abort', stop, { once: true })
  })
}

async function loadProgress() {
  const stored = await getConfigValue(PROGRESS_KEY)

  return stored ? JSON.parse(stored) : null
}

function saveProgress(progress) {
  return setConfigValue(PROGRESS_KEY, JSON.stringify(progress))
}

function startProgress() {
  return {
    cutoff: new Date().toISOString(),
    windowStart: RECOVERY_SINCE.toISOString(),
    done: [],
    deferred: [],
    failures: {},
    counts: Object.fromEntries(COUNTS.map(name => [name, 0])),
    finishedAt: null,
  }
}

function keyOf({ repoFullName, pullRequest }) {
  return `${repoFullName}#${pullRequest.number}`
}

async function waitForGithub({ signal, logger }) {
  await sleep(PAUSE_BETWEEN_PULL_REQUESTS_MS, signal)

  const low = (await getRateLimits()).filter(limit => limit.remaining < RATE_LIMIT_RESERVE)

  if (low.length === 0) return

  const resetAt = Math.max(...low.map(limit => limit.reset * 1000))

  logger.log(`[review] Recovery waits until ${new Date(resetAt).toISOString()} to leave GitHub calls to the reviews`)
  await sleep(resetAt - Date.now() + RATE_LIMIT_MARGIN_MS, signal)
}

function addCounts(progress, counts) {
  const { reviews, completed, findings, skippedReviews, skippedFindings } = counts
  const added = { reviews, completed, findings, skippedReviews, skippedFindings }

  for (const [name, value] of Object.entries(added)) progress.counts[name] += value
  if (reviews + completed > 0) progress.counts.pullRequests += 1
}

async function isReachable() {
  try {
    await getRateLimits()
    await loadProgress()

    return true
  } catch {
    return false
  }
}

async function isSkipped({ progress }, key, err) {
  if (UNREADABLE_STATUSES.has(err?.status)) return true
  if (!(await isReachable())) return false

  progress.failures[key] = (progress.failures[key] ?? 0) + 1
  await saveProgress(progress)

  return progress.failures[key] >= MAX_FAILURES
}

async function recoverOne(run, key, loadPull) {
  const { progress, reviewerLogin, logger } = run
  const options = { reviewerLogin, since: RECOVERY_SINCE, until: new Date(progress.cutoff), logger }

  await waitForGithub(run)

  progress.deferred = progress.deferred.filter(deferred => deferred !== key)

  try {
    const counts = await recoverPullRequest(await loadPull(), options)

    delete progress.failures[key]

    if (counts.deferred) progress.deferred.push(key)
    else addCounts(progress, counts)
  } catch (err) {
    if (run.signal.aborted || !(await isSkipped(run, key, err))) throw err

    delete progress.failures[key]
    progress.counts.skippedPullRequests += 1
    logger.error(`[review] Skipped ${key} in the recovery of the published reviews:`, err)
  }
}

async function recoverListed(run, pull) {
  const key = keyOf(pull)

  if (run.progress.done.includes(key)) return

  await recoverOne(run, key, () => pull)
  run.progress.done.push(key)
  await saveProgress(run.progress)
}

async function searchWindow(run, window) {
  await waitForGithub(run)

  const { pullRequests } = await searchReviewedPullRequests(run.reviewerLogin, window)

  if (pullRequests) return pullRequests

  const end = window.to ?? new Date()
  const middle = new Date((window.from.getTime() + end.getTime()) / 2)
  const first = await searchWindow(run, { from: window.from, to: middle })
  const second = await searchWindow(run, { from: middle, to: window.to })

  return [...first, ...second]
}

function windowFrom(start) {
  const from = new Date(start)
  const to = new Date(from.getTime() + WINDOW_MS)

  return { from, to: to < new Date() ? to : null }
}

async function recoverWindows(run) {
  const { progress, logger } = run
  let window = windowFrom(progress.windowStart)

  while (window) {
    const pulls = await searchWindow(run, window)
    const until = window.to?.toISOString() ?? 'now'

    logger.log(`[review] Recovery: ${pulls.length} pull request(s) updated from ${progress.windowStart} to ${until}`)

    for (const pull of pulls) await recoverListed(run, pull)

    if (!window.to) return

    progress.windowStart = window.to.toISOString()
    await saveProgress(progress)
    window = windowFrom(progress.windowStart)
  }
}

async function loadDeferred(key) {
  const [repoFullName, number] = key.split('#')

  return { repoFullName, pullRequest: await getPullRequest(repoFullName, Number(number)) }
}

async function recoverDeferred(run) {
  const { progress, signal, logger } = run

  for (let round = 0; progress.deferred.length > 0 && round < MAX_DEFERRED_ROUNDS; round += 1) {
    await sleep(RETRY_DELAY_MS, signal)

    for (const key of [...progress.deferred]) {
      await recoverOne(run, key, () => loadDeferred(key))
      await saveProgress(progress)
    }
  }

  if (progress.deferred.length === 0) return

  logger.error(`[review] Skipped ${progress.deferred.join(', ')} in the recovery: a review never finished`)
  progress.counts.skippedPullRequests += progress.deferred.length
  progress.deferred = []
}

async function finish({ progress, logger }) {
  const { pullRequests, reviews, completed, findings, skippedPullRequests, skippedReviews, skippedFindings } =
    progress.counts

  progress.finishedAt = new Date().toISOString()
  await saveProgress(progress)

  logger.log(
    `[review] Recovered the reviews published from ${RECOVERY_SINCE.toISOString()} to ${progress.cutoff}: ${pullRequests} pull request(s), ${reviews} review(s) saved and ${completed} completed, ${findings} finding(s) in threads; skipped ${skippedPullRequests} pull request(s), ${skippedReviews} review(s) and ${skippedFindings} finding(s)`
  )
}

async function recoverAll({ loadReviewerLogin, logger, signal }) {
  const stored = await loadProgress()

  if (stored?.finishedAt) return true
  if (!(await getGithubToken())) return false

  const reviewerLogin = await loadReviewerLogin()

  if (!reviewerLogin) return false

  const progress = stored ?? startProgress()
  const run = { progress, reviewerLogin, logger, signal }

  if (!stored) await saveProgress(progress)

  await recoverWindows(run)
  await recoverDeferred(run)
  await finish(run)

  return true
}

async function runUntilDone(options) {
  const { signal, logger } = options

  while (!signal.aborted) {
    try {
      if (await recoverAll(options)) return
    } catch (err) {
      if (signal.aborted) return

      logger.error('[review] The recovery of the published reviews stopped; trying again in 10 minutes:', err)
    }

    await sleep(RETRY_DELAY_MS, signal).catch(() => {})
  }
}

export function startReviewRecovery({ loadReviewerLogin, logger = console }) {
  if (controller) return null

  controller = new AbortController()

  return runUntilDone({ loadReviewerLogin, logger, signal: controller.signal })
}

export function stopReviewRecovery() {
  controller?.abort()
  controller = null
}

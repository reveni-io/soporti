import { describeInstant } from '../agent/clock.js'
import { getGoogleAccessToken, invalidateGoogleAccessToken } from './settings.js'

const REQUEST_TIMEOUT_MS = 15_000
const MAX_DETAIL_CHARS = 300
const SCOPE_REASONS = new Set(['insufficientPermissions', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'])
const RATE_LIMIT_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'RESOURCE_EXHAUSTED'])
const RATE_LIMIT_RETRY_BUDGET_MS = 60_000
const FIRST_RETRY_DELAY_MS = 1_000
const MAX_RETRY_JITTER_MS = 1_000
const MS_PER_SECOND = 1000
const RETRY_AFTER_SECONDS_RE = /^[1-9]\d*$/
const SERVER_ERROR_STATUS = 500

async function readFailure(res) {
  try {
    const { error } = JSON.parse(await res.text())

    return {
      reason: error?.errors?.[0]?.reason || error?.status || '',
      detail: String(error?.message || '').slice(0, MAX_DETAIL_CHARS),
    }
  } catch {
    return { reason: '', detail: '' }
  }
}

function readRetryAfterMs(headers) {
  const value = headers.get('retry-after')?.trim()
  if (!value || !RETRY_AFTER_SECONDS_RE.test(value)) return null

  return Number(value) * MS_PER_SECOND
}

function isRateLimited({ status, reason }) {
  return status === 429 || (status === 403 && RATE_LIMIT_REASONS.has(reason))
}

function isTemporaryFailure(failure) {
  return isRateLimited(failure) || failure.status >= SERVER_ERROR_STATUS
}

function isReconnectFailure({ status, reason }) {
  return status === 401 || SCOPE_REASONS.has(reason)
}

function requestError(message, { isTemporary, needsReconnect = false, cause = undefined }) {
  return Object.assign(new Error(message, { cause }), { isTemporary, needsReconnect })
}

function describeFailure(service, failure) {
  const { status, reason, detail } = failure

  if (status === 401) return `${service} rejected the Google access. Reconnect Google from Settings → Connections.`
  if (SCOPE_REASONS.has(reason)) {
    return `${service} access was not granted. Reconnect Google from Settings → Connections and allow ${service}.`
  }
  if (isRateLimited(failure)) return `${service} is rate-limiting requests. Try again shortly.`
  if (status === 404) return `${service} found nothing with that id. It may have been deleted, or the id is wrong.`
  if (status === 400 || status === 403) return `${service} refused the request (${status}): ${detail || reason}`

  return `${service} request failed (${status}).`
}

async function reach(url, { token, method, body, signal }) {
  const payload = body ? JSON.stringify(body) : undefined

  try {
    return await fetch(url, {
      method,
      signal,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: payload,
    })
  } catch (err) {
    if (err?.name === 'AbortError') throw err

    throw requestError(err.message, { isTemporary: true, cause: err })
  }
}

async function send(url, token, { method, body, service }) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const res = await reach(url, { token, method, body, signal: controller.signal })
    if (res.ok) return { ok: true, status: res.status, data: await res.json() }

    return { ok: false, status: res.status, retryAfterMs: readRetryAfterMs(res.headers), ...(await readFailure(res)) }
  } catch (err) {
    if (err?.name !== 'AbortError') throw err

    throw requestError(`${service} did not answer in time. Try again with a narrower request.`, {
      isTemporary: true,
      cause: err,
    })
  } finally {
    clearTimeout(timer)
  }
}

async function attempt(userId, url, options) {
  await options.awaitTurn?.()

  return send(url, await getGoogleAccessToken(userId), options)
}

async function sendAuthorized(userId, url, options) {
  const result = await attempt(userId, url, options)
  if (result.status !== 401) return result

  invalidateGoogleAccessToken(userId)
  return attempt(userId, url, options)
}

function backoffDelayMs(retry) {
  return FIRST_RETRY_DELAY_MS * 2 ** retry + Math.floor(Math.random() * MAX_RETRY_JITTER_MS)
}

function nextRetryDelayMs({ retryAfterMs }, { retry, remainingMs }) {
  if (retryAfterMs !== null) return retryAfterMs <= remainingMs ? retryAfterMs : null
  if (remainingMs <= 0) return null

  return Math.min(backoffDelayMs(retry), remainingMs)
}

function sleep(ms, signal) {
  if (signal?.aborted) return Promise.reject(signal.reason)

  return new Promise((resolve, reject) => {
    function stop() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop)
      resolve()
    }, ms)

    signal?.addEventListener('abort', stop, { once: true })
  })
}

export async function googleRequest(
  userId,
  url,
  { method = 'GET', body = null, service, awaitTurn = null, signal = null }
) {
  const options = { method, body, service, awaitTurn }
  let result = await sendAuthorized(userId, url, options)
  let waitedMs = 0

  for (let retry = 0; isRateLimited(result); retry++) {
    const delayMs = nextRetryDelayMs(result, { retry, remainingMs: RATE_LIMIT_RETRY_BUDGET_MS - waitedMs })
    if (delayMs === null) break

    await sleep(delayMs, signal)
    waitedMs += delayMs
    result = await sendAuthorized(userId, url, options)
  }

  if (!result.ok) {
    throw requestError(describeFailure(service, result), {
      isTemporary: isTemporaryFailure(result),
      needsReconnect: isReconnectFailure(result),
    })
  }

  return result.data
}

export function toZonedTime(value, timeZone) {
  const instant = new Date(value)
  if (value === null || value === undefined || Number.isNaN(instant.getTime())) return value

  return describeInstant(instant, timeZone).local
}

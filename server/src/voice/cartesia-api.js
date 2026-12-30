import { redactSecrets } from '../review/output-guard.js'
import { SpeechProviderError } from './speech-error.js'

const API_URL = 'https://api.cartesia.ai'
const CARTESIA_VERSION = '2026-08-14'
const UNAUTHORIZED = 401
const PAYMENT_REQUIRED = 402
const FORBIDDEN = 403
const TOO_MANY_REQUESTS = 429
const QUOTA_EXCEEDED_CODE = 'quota_exceeded'
const CONCURRENCY_LIMITED_CODE = 'concurrency_limited'
const ERROR_DETAIL_CHARS = 200
const REDACTED = '[redacted]'
const WHITESPACE_RE = /\s+/g

const FAILURES = {
  invalidKey: {
    message: 'Cartesia rejected the API key: replace it in /admin → Voice.',
    userMessage: 'Voice mode cannot speak right now: an admin has to check the voice provider key in /admin → Voice.',
  },
  quotaExceeded: {
    message: 'Cartesia has run out of credits: add more to the Cartesia account or switch provider in /admin → Voice.',
    userMessage: 'Voice mode cannot speak right now: the voice provider has run out of credits. Let an admin know.',
  },
  rateLimited: {
    message: 'Cartesia is already handling as many requests as its plan allows: try again in a moment.',
    userMessage: 'Too many answers are being read aloud at once. Try again in a moment.',
  },
}

function classifyFailure(status, errorCode) {
  if (status === UNAUTHORIZED || status === FORBIDDEN) return FAILURES.invalidKey
  if (status === PAYMENT_REQUIRED || errorCode === QUOTA_EXCEEDED_CODE) return FAILURES.quotaExceeded
  if (status === TOO_MANY_REQUESTS || errorCode === CONCURRENCY_LIMITED_CODE) return FAILURES.rateLimited

  return null
}

function cleanDetail(detail, apiKey) {
  const text = String(detail ?? '')
  const withoutKey = apiKey ? text.replaceAll(apiKey, REDACTED) : text

  return redactSecrets(withoutKey).replace(WHITESPACE_RE, ' ').trim().slice(0, ERROR_DETAIL_CHARS)
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function cartesiaFailure({ status, errorCode, detail, apiKey, action }) {
  const known = classifyFailure(status, errorCode)

  if (known) return new SpeechProviderError(known.message, known.userMessage)

  return new SpeechProviderError(`Cartesia could not ${action} (HTTP ${status}): ${cleanDetail(detail, apiKey)}`)
}

async function responseFailure(response, { apiKey, action }) {
  const text = await response.text().catch(() => '')
  const body = parseJson(text)

  return cartesiaFailure({
    status: response.status,
    errorCode: body?.error_code,
    detail: body?.message ?? body?.title ?? text,
    apiKey,
    action,
  })
}

function requestHeaders(apiKey, body) {
  const headers = { Authorization: `Bearer ${apiKey}`, 'Cartesia-Version': CARTESIA_VERSION }

  if (body === undefined) return headers

  return { ...headers, 'Content-Type': 'application/json' }
}

export async function cartesiaRequest(path, { apiKey, action, body, signal }) {
  const response = await fetch(`${API_URL}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: requestHeaders(apiKey, body),
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  })

  if (!response.ok) throw await responseFailure(response, { apiKey, action })

  return response
}

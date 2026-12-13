const TIMEOUT_ERROR_NAME = 'TimeoutError'
const MAX_ERROR_CHARS = 500
const MS_PER_SECOND = 1000

export function withoutEmptyValues(body) {
  return Object.fromEntries(
    Object.entries(body).filter(([, value]) => value != null && !(Array.isArray(value) && value.length === 0))
  )
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

async function send(url, { vendor, apiKey, method, body, timeoutMs }) {
  try {
    return await fetch(url, {
      method: method ?? (body ? 'POST' : 'GET'),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(withoutEmptyValues(body)) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (err) {
    if (err.name !== TIMEOUT_ERROR_NAME) throw err

    throw new Error(
      `${vendor} did not answer within ${timeoutMs / MS_PER_SECOND} seconds. Try again with a narrower request.`,
      { cause: err }
    )
  }
}

async function describeFailure(res, { vendor, statusErrors, readErrorDetail }) {
  if (statusErrors[res.status]) return statusErrors[res.status]

  const text = await res.text()
  const detail = readErrorDetail(parseJson(text)) || text

  return `${vendor} request failed (${res.status}): ${detail.slice(0, MAX_ERROR_CHARS)}`
}

export async function requestJson(url, options) {
  const res = await send(url, options)
  if (!res.ok) throw new Error(await describeFailure(res, options))

  return res.json()
}

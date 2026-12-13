export const MAX_RETRIES = 2

const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504, 529])

export function retryPolicy({ normalized }) {
  if (normalized.isAbort) return false
  if (normalized.isNetworkError) return true

  return normalized.statusCode !== undefined && RETRYABLE_STATUS.has(normalized.statusCode)
}

export function retrySettings() {
  return { retry: { maxRetries: MAX_RETRIES, policy: retryPolicy } }
}

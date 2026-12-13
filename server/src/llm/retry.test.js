import { describe, it, expect } from 'vitest'
import { MAX_RETRIES, retryPolicy, retrySettings } from './retry.js'

describe('retryPolicy', () => {
  it('retries transient transport failures', () => {
    expect(retryPolicy({ normalized: { isAbort: false, isNetworkError: true } })).toBe(true)
  })

  it('retries rate limits and server errors', () => {
    for (const statusCode of [408, 429, 500, 502, 503, 529]) {
      expect(retryPolicy({ normalized: { isAbort: false, isNetworkError: false, statusCode } })).toBe(true)
    }
  })

  it('does not retry a client error the request will never pass', () => {
    for (const statusCode of [400, 401, 403, 404, 422]) {
      expect(retryPolicy({ normalized: { isAbort: false, isNetworkError: false, statusCode } })).toBe(false)
    }
  })

  it('never retries an aborted request', () => {
    expect(retryPolicy({ normalized: { isAbort: true, isNetworkError: true, statusCode: 429 } })).toBe(false)
  })

  it('does not retry when the error carries no status at all', () => {
    expect(retryPolicy({ normalized: { isAbort: false, isNetworkError: false } })).toBe(false)
  })
})

describe('retrySettings', () => {
  it('asks the runner to retry, because the adapters have no retries of their own', () => {
    const { retry } = retrySettings()

    expect(retry.maxRetries).toBe(MAX_RETRIES)
    expect(retry.policy).toBe(retryPolicy)
  })
})

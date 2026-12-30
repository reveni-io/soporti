import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cartesiaFailure, cartesiaRequest } from './cartesia-api.js'

const API_KEY = 'sk_car_TestKey1234567890abcd'
const fetchMock = vi.fn()

function errorResponse(status, body) {
  return { ok: false, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('cartesiaRequest', () => {
  it('sends a GET with the key and the pinned API version', async () => {
    const response = { ok: true, status: 200 }
    fetchMock.mockResolvedValue(response)

    const result = await cartesiaRequest('/voices?limit=10', { apiKey: API_KEY, action: 'list the voices' })

    expect(result).toBe(response)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('https://api.cartesia.ai/voices?limit=10', {
      method: 'GET',
      headers: { Authorization: `Bearer ${API_KEY}`, 'Cartesia-Version': '2026-08-14' },
      body: undefined,
      signal: undefined,
    })
  })

  it('sends a JSON POST when there is a body, with the caller signal', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200 })
    const signal = new AbortController().signal

    await cartesiaRequest('/tts/sse', { apiKey: API_KEY, action: 'speak', body: { transcript: 'Hi' }, signal })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('https://api.cartesia.ai/tts/sse', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        'Cartesia-Version': '2026-08-14',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ transcript: 'Hi' }),
      signal,
    })
  })

  it('reports a rejected key so an admin can replace it', async () => {
    fetchMock.mockResolvedValue(errorResponse(401, { title: 'Unauthorized', message: 'Invalid API key' }))

    const failure = await cartesiaRequest('/voices', { apiKey: API_KEY, action: 'list the voices' }).catch(e => e)

    expect(failure.name).toBe('SpeechProviderError')
    expect(failure.message).toBe('Cartesia rejected the API key: replace it in /admin → Voice.')
    expect(failure.userMessage).toBe(
      'Voice mode cannot speak right now: an admin has to check the voice provider key in /admin → Voice.'
    )
  })

  it('reports a forbidden key the same way', async () => {
    fetchMock.mockResolvedValue(errorResponse(403, ''))

    await expect(cartesiaRequest('/voices', { apiKey: API_KEY, action: 'list the voices' })).rejects.toThrow(
      'Cartesia rejected the API key'
    )
  })

  it('reports that the account has run out of credits', async () => {
    fetchMock.mockResolvedValue(
      errorResponse(400, { error_code: 'quota_exceeded', title: 'Quota exceeded', message: 'No credits left.' })
    )

    const failure = await cartesiaRequest('/tts/sse', { apiKey: API_KEY, action: 'speak', body: {} }).catch(e => e)

    expect(failure.message).toBe(
      'Cartesia has run out of credits: add more to the Cartesia account or switch provider in /admin → Voice.'
    )
    expect(failure.userMessage).toBe(
      'Voice mode cannot speak right now: the voice provider has run out of credits. Let an admin know.'
    )
  })

  it('reports too many requests at once', async () => {
    fetchMock.mockResolvedValue(
      errorResponse(429, { error_code: 'concurrency_limited', title: 'Too many concurrent requests' })
    )

    const failure = await cartesiaRequest('/tts/sse', { apiKey: API_KEY, action: 'speak', body: {} }).catch(e => e)

    expect(failure.message).toBe(
      'Cartesia is already handling as many requests as its plan allows: try again in a moment.'
    )
    expect(failure.userMessage).toBe('Too many answers are being read aloud at once. Try again in a moment.')
  })

  it('reports any other failure with its status and a short, clean detail', async () => {
    fetchMock.mockResolvedValue(
      errorResponse(400, { error_code: 'model_not_found', title: 'Invalid model', message: 'The model is not valid.' })
    )

    const failure = await cartesiaRequest('/tts/sse', { apiKey: API_KEY, action: 'speak', body: {} }).catch(e => e)

    expect(failure.message).toBe('Cartesia could not speak (HTTP 400): The model is not valid.')
    expect(failure.userMessage).toBeNull()
  })

  it('never repeats the key or anything shaped like one in the detail', async () => {
    fetchMock.mockResolvedValue(
      errorResponse(500, `Bad key ${API_KEY} and sk_car_Another1234567890xyz\n${'x'.repeat(400)}`)
    )

    const failure = await cartesiaRequest('/voices', { apiKey: API_KEY, action: 'list the voices' }).catch(e => e)

    expect(failure.message).not.toContain(API_KEY)
    expect(failure.message).not.toContain('sk_car_Another')
    expect(failure.message).toMatch(
      /^Cartesia could not list the voices \(HTTP 500\): Bad key \[redacted\] and \[redacted\] x+$/
    )
    expect(failure.message.length).toBeLessThan(260)
  })

  it('still reports the status when the error body cannot be read', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503, text: async () => Promise.reject(new Error('gone')) })

    await expect(cartesiaRequest('/voices', { apiKey: API_KEY, action: 'list the voices' })).rejects.toThrow(
      'Cartesia could not list the voices (HTTP 503): '
    )
  })
})

describe('voice that no longer exists', () => {
  it('asks an admin to choose another voice', async () => {
    fetchMock.mockResolvedValue(errorResponse(400, { error_code: 'voice_not_found', title: 'Voice not found' }))

    const failure = await cartesiaRequest('/tts/sse', { apiKey: API_KEY, action: 'speak', body: {} }).catch(e => e)

    expect(failure.message).toBe('The Cartesia voice chosen in /admin → Voice no longer exists: choose another one.')
    expect(failure.userMessage).toBe(
      'Voice mode cannot speak right now: an admin has to choose another voice in /admin → Voice.'
    )
    expect(failure.upstreamStatus).toBe(400)
  })
})

describe('cartesiaFailure', () => {
  it('classifies the error code of a failure reported mid-stream', () => {
    const failure = cartesiaFailure({ status: 200, errorCode: 'quota_exceeded', detail: '', apiKey: API_KEY })

    expect(failure.message).toContain('run out of credits')
  })
})

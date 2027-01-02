import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const getGoogleAccessToken = vi.fn()
const invalidateGoogleAccessToken = vi.fn()
vi.mock('./settings.js', () => ({ getGoogleAccessToken, invalidateGoogleAccessToken }))

const { googleRequest, toZonedTime } = await import('./api.js')

const URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages'
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send'
const RATE_LIMIT_MESSAGE = 'Gmail is rate-limiting requests. Try again shortly.'

function jsonResponse(body, status = 200, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => body,
    text: async () => JSON.stringify(body),
  }
}

function googleError(status, reason, message, headers = {}) {
  return jsonResponse({ error: { code: status, message, errors: [{ reason }] } }, status, headers)
}

beforeEach(() => {
  vi.clearAllMocks()
  getGoogleAccessToken.mockResolvedValue('ya29.first')
  global.fetch = vi.fn()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('googleRequest', () => {
  it('sends the access token of the requesting user and returns the json body', async () => {
    global.fetch.mockResolvedValue(jsonResponse({ messages: [] }))

    const data = await googleRequest(7, URL, { service: 'Gmail' })

    expect(data).toEqual({ messages: [] })
    expect(getGoogleAccessToken).toHaveBeenCalledWith(7)
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toBe(URL)
    expect(options.method).toBe('GET')
    expect(options.headers.Authorization).toBe('Bearer ya29.first')
    expect(options.body).toBeUndefined()
  })

  it('posts a json body', async () => {
    global.fetch.mockResolvedValue(jsonResponse({ calendars: {} }))

    await googleRequest(7, URL, { method: 'POST', body: { items: [{ id: 'primary' }] }, service: 'Google Calendar' })

    const [, options] = global.fetch.mock.calls[0]
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ items: [{ id: 'primary' }] })
  })

  it('drops the cached token and retries once with a fresh one after a 401', async () => {
    getGoogleAccessToken.mockResolvedValueOnce('ya29.stale').mockResolvedValueOnce('ya29.fresh')
    global.fetch.mockResolvedValueOnce(jsonResponse({}, 401)).mockResolvedValueOnce(jsonResponse({ ok: 1 }))

    const data = await googleRequest(7, URL, { service: 'Gmail' })

    expect(data).toEqual({ ok: 1 })
    expect(invalidateGoogleAccessToken).toHaveBeenCalledTimes(1)
    expect(invalidateGoogleAccessToken).toHaveBeenCalledWith(7)
    expect(global.fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer ya29.fresh')
  })

  it('waits its turn again before resending with a fresh token, since the rejected request counted too', async () => {
    const awaitTurn = vi.fn().mockResolvedValue()
    getGoogleAccessToken.mockResolvedValueOnce('ya29.stale').mockResolvedValueOnce('ya29.fresh')
    global.fetch.mockResolvedValueOnce(jsonResponse({}, 401)).mockResolvedValueOnce(jsonResponse({ ok: 1 }))

    const data = await googleRequest(7, URL, { service: 'Gmail', awaitTurn })

    expect(data).toEqual({ ok: 1 })
    expect(awaitTurn).toHaveBeenCalledTimes(2)
    expect(awaitTurn).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('asks to reconnect when the fresh token is rejected too', async () => {
    global.fetch.mockResolvedValue(jsonResponse({}, 401))

    await expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toMatchObject({
      message: 'Gmail rejected the Google access. Reconnect Google from Settings → Connections.',
      needsReconnect: true,
    })
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('surfaces the connection error without calling Google', async () => {
    getGoogleAccessToken.mockRejectedValue(
      new Error('Google is not connected. Connect it from Settings → Connections.')
    )

    await expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toThrow('Google is not connected')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('explains a missing scope', async () => {
    global.fetch.mockResolvedValue(googleError(403, 'insufficientPermissions', 'Insufficient Permission'))

    await expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toMatchObject({
      message: 'Gmail access was not granted. Reconnect Google from Settings → Connections and allow Gmail.',
      needsReconnect: true,
    })
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('fails at once on a 403 for a reason other than the rate limit', async () => {
    global.fetch.mockResolvedValue(googleError(403, 'domainPolicy', 'The domain administrators disabled Gmail apps.'))

    await expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toThrow(
      'Gmail refused the request (403): The domain administrators disabled Gmail apps.'
    )
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('explains an unknown id', async () => {
    global.fetch.mockResolvedValue(googleError(404, 'notFound', 'Requested entity was not found.'))

    await expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toThrow('Gmail found nothing with that id')
  })

  it('passes on what Google said about a refused request', async () => {
    global.fetch.mockResolvedValue(googleError(400, 'badRequest', 'Bad Request: timeMax before timeMin'))

    await expect(googleRequest(7, URL, { service: 'Google Calendar' })).rejects.toThrow(
      'Google Calendar refused the request (400): Bad Request: timeMax before timeMin'
    )
  })

  it('reports the status of an unexpected failure without retrying it', async () => {
    global.fetch.mockResolvedValue({ ok: false, status: 503, headers: new Headers(), text: async () => 'not json' })

    await expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toThrow('Gmail request failed (503).')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('never repeats a send that failed with a server error, since it may have gone out', async () => {
    global.fetch.mockResolvedValue(googleError(500, 'backendError', 'Backend Error'))

    await expect(
      googleRequest(7, SEND_URL, { method: 'POST', body: { raw: 'abc' }, service: 'Gmail' })
    ).rejects.toThrow('Gmail request failed (500).')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('aborts a send that takes too long and never repeats it', async () => {
    vi.useFakeTimers()
    global.fetch.mockImplementation((_url, { signal }) => {
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
      })
    })

    const pending = expect(
      googleRequest(7, SEND_URL, { method: 'POST', body: { raw: 'abc' }, service: 'Gmail' })
    ).rejects.toMatchObject({ message: expect.stringContaining('Gmail did not answer in time'), isTemporary: true })
    await vi.advanceTimersByTimeAsync(120_000)

    await pending
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('passes a network failure through without retrying it', async () => {
    global.fetch.mockRejectedValue(new Error('ECONNRESET'))

    await expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toMatchObject({
      message: 'ECONNRESET',
      isTemporary: true,
    })
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('does not take an answer it cannot read as a network failure, since asking again gets the same answer', async () => {
    const unreadable = new SyntaxError('Unexpected token < in JSON')
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => {
        throw unreadable
      },
    })

    const failure = await googleRequest(7, URL, { service: 'Gmail' }).catch(err => err)

    expect(failure).toBe(unreadable)
    expect(failure.isTemporary).toBeUndefined()
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a server error', googleError(503, 'backendError', 'Backend Error'), true],
    ['a refused request', googleError(400, 'invalidArgument', 'Invalid To header'), false],
    ['a missing scope', googleError(403, 'insufficientPermissions', 'Insufficient Permission'), false],
    ['an unknown id', googleError(404, 'notFound', 'Requested entity was not found.'), false],
  ])('tells whether %s is worth trying again later', async (_case, response, isTemporary) => {
    global.fetch.mockResolvedValue(response)

    await expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toMatchObject({ isTemporary })
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['a server error', googleError(503, 'backendError', 'Backend Error')],
    ['a refused request', googleError(400, 'invalidArgument', 'Invalid To header')],
    ['a 403 for another reason', googleError(403, 'domainPolicy', 'The domain administrators disabled Gmail apps.')],
    ['an unknown id', googleError(404, 'notFound', 'Requested entity was not found.')],
  ])('does not ask to reconnect Google for %s', async (_case, response) => {
    global.fetch.mockResolvedValue(response)

    await expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toMatchObject({ needsReconnect: false })
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('googleRequest over the rate limit', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
  })

  it('waits a second after a 429 and returns what the retry gets', async () => {
    global.fetch
      .mockResolvedValueOnce(googleError(429, 'rateLimitExceeded', 'Too many concurrent requests for user'))
      .mockResolvedValueOnce(jsonResponse({ messages: [] }))

    const pending = googleRequest(7, URL, { service: 'Gmail' })
    await vi.advanceTimersByTimeAsync(999)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)

    await expect(pending).resolves.toEqual({ messages: [] })
    expect(global.fetch).toHaveBeenCalledTimes(2)
  })

  it('waits longer each time a 403 over the user rate limit comes back', async () => {
    global.fetch
      .mockResolvedValueOnce(googleError(403, 'userRateLimitExceeded', 'User rate limit exceeded'))
      .mockResolvedValueOnce(googleError(403, 'rateLimitExceeded', 'Rate limit exceeded'))
      .mockResolvedValueOnce(jsonResponse({ ok: 1 }))

    const pending = googleRequest(7, URL, { service: 'Google Calendar' })
    await vi.advanceTimersByTimeAsync(1_000)
    expect(global.fetch).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1_999)
    expect(global.fetch).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)

    await expect(pending).resolves.toEqual({ ok: 1 })
    expect(global.fetch).toHaveBeenCalledTimes(3)
  })

  it('varies each wait so requests limited together do not retry together', async () => {
    Math.random.mockReturnValueOnce(0.1).mockReturnValueOnce(0.9)
    const limited = new Set()
    global.fetch.mockImplementation(async url => {
      if (limited.has(url)) return jsonResponse({ url })

      limited.add(url)
      return googleError(429, 'RESOURCE_EXHAUSTED', 'Quota exceeded')
    })

    const first = googleRequest(7, `${URL}?q=a`, { service: 'Gmail' })
    const second = googleRequest(7, `${URL}?q=b`, { service: 'Gmail' })
    await vi.advanceTimersByTimeAsync(1_100)
    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([`${URL}?q=a`, `${URL}?q=b`, `${URL}?q=a`])
    await vi.advanceTimersByTimeAsync(800)

    await expect(Promise.all([first, second])).resolves.toEqual([{ url: `${URL}?q=a` }, { url: `${URL}?q=b` }])
    expect(global.fetch).toHaveBeenCalledTimes(4)
  })

  it('keeps its own waits when Retry-After is zero or not a number of seconds', async () => {
    global.fetch
      .mockResolvedValueOnce(googleError(429, 'rateLimitExceeded', 'Too many requests', { 'Retry-After': '0' }))
      .mockResolvedValueOnce(
        googleError(429, 'rateLimitExceeded', 'Too many requests', { 'Retry-After': 'Wed, 30 Dec 2026 08:00:00 GMT' })
      )
      .mockResolvedValueOnce(jsonResponse({ ok: 1 }))

    const pending = googleRequest(7, URL, { service: 'Gmail' })
    await vi.advanceTimersByTimeAsync(1_000)
    expect(global.fetch).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(2_000)

    await expect(pending).resolves.toEqual({ ok: 1 })
    expect(global.fetch).toHaveBeenCalledTimes(3)
  })

  it('refreshes the token when it expires between two retries', async () => {
    getGoogleAccessToken
      .mockResolvedValueOnce('ya29.first')
      .mockResolvedValueOnce('ya29.stale')
      .mockResolvedValueOnce('ya29.fresh')
    global.fetch
      .mockResolvedValueOnce(googleError(429, 'rateLimitExceeded', 'Too many requests'))
      .mockResolvedValueOnce(jsonResponse({}, 401))
      .mockResolvedValueOnce(jsonResponse({ ok: 1 }))

    const pending = googleRequest(7, URL, { service: 'Gmail' })
    await vi.advanceTimersByTimeAsync(1_000)

    await expect(pending).resolves.toEqual({ ok: 1 })
    expect(invalidateGoogleAccessToken).toHaveBeenCalledTimes(1)
    expect(invalidateGoogleAccessToken).toHaveBeenCalledWith(7)
    expect(global.fetch.mock.calls.map(([, options]) => options.headers.Authorization)).toEqual([
      'Bearer ya29.first',
      'Bearer ya29.stale',
      'Bearer ya29.fresh',
    ])
  })

  it('waits as long as Retry-After asks', async () => {
    global.fetch
      .mockResolvedValueOnce(googleError(429, 'rateLimitExceeded', 'Too many requests', { 'Retry-After': '7' }))
      .mockResolvedValueOnce(jsonResponse({ ok: 1 }))

    const pending = googleRequest(7, URL, { service: 'Gmail' })
    await vi.advanceTimersByTimeAsync(6_999)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)

    await expect(pending).resolves.toEqual({ ok: 1 })
  })

  it('fails at once when Retry-After asks for more than is left of the minute', async () => {
    global.fetch.mockResolvedValue(googleError(429, 'rateLimitExceeded', 'Too many requests', { 'Retry-After': '90' }))

    await expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toThrow(RATE_LIMIT_MESSAGE)
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it('gives up with the rate-limit message after about a minute of waiting', async () => {
    global.fetch.mockResolvedValue(googleError(403, 'userRateLimitExceeded', 'User rate limit exceeded'))

    const pending = expect(googleRequest(7, URL, { service: 'Gmail' })).rejects.toMatchObject({
      message: RATE_LIMIT_MESSAGE,
      isTemporary: true,
    })
    await vi.advanceTimersByTimeAsync(59_999)
    expect(global.fetch).toHaveBeenCalledTimes(6)
    await vi.advanceTimersByTimeAsync(1)

    await pending
    expect(global.fetch).toHaveBeenCalledTimes(7)
  })

  it('waits its turn before every attempt, so the retries count against the quota too', async () => {
    const turns = []
    const awaitTurn = vi.fn(async () => turns.push(global.fetch.mock.calls.length))
    global.fetch
      .mockResolvedValueOnce(googleError(429, 'rateLimitExceeded', 'Too many requests'))
      .mockResolvedValueOnce(jsonResponse({ ok: 1 }))

    const pending = googleRequest(7, URL, { service: 'Gmail', awaitTurn })
    await vi.advanceTimersByTimeAsync(1_000)

    await expect(pending).resolves.toEqual({ ok: 1 })
    expect(awaitTurn).toHaveBeenCalledTimes(2)
    expect(turns).toEqual([0, 1])
  })

  it('stops waiting to retry once the chat is stopped, and does not send again', async () => {
    const chat = new AbortController()
    global.fetch.mockResolvedValue(googleError(429, 'rateLimitExceeded', 'Too many requests'))

    const pending = expect(
      googleRequest(7, SEND_URL, { method: 'POST', body: { raw: 'abc' }, service: 'Gmail', signal: chat.signal })
    ).rejects.toThrow('The user stopped this chat.')
    await vi.advanceTimersByTimeAsync(500)
    chat.abort(new Error('The user stopped this chat.'))

    await pending
    await vi.advanceTimersByTimeAsync(60_000)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(
      SEND_URL,
      expect.objectContaining({ method: 'POST', body: '{"raw":"abc"}' })
    )
  })

  it('does not wait to retry for a chat already stopped', async () => {
    const chat = new AbortController()
    chat.abort(new Error('The user stopped this chat.'))
    global.fetch.mockResolvedValue(googleError(429, 'rateLimitExceeded', 'Too many requests'))

    await expect(googleRequest(7, URL, { service: 'Gmail', signal: chat.signal })).rejects.toThrow(
      'The user stopped this chat.'
    )
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(URL, expect.objectContaining({ method: 'GET', body: undefined }))
  })

  it('retries a send that Google refused over the limit, with the same email', async () => {
    global.fetch
      .mockResolvedValueOnce(googleError(429, 'rateLimitExceeded', 'Too many requests'))
      .mockResolvedValueOnce(jsonResponse({ id: 'm1', threadId: 't1' }))

    const pending = googleRequest(7, SEND_URL, { method: 'POST', body: { raw: 'abc' }, service: 'Gmail' })
    await vi.advanceTimersByTimeAsync(1_000)

    await expect(pending).resolves.toEqual({ id: 'm1', threadId: 't1' })
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls.map(([url, options]) => [url, JSON.parse(options.body)])).toEqual([
      [SEND_URL, { raw: 'abc' }],
      [SEND_URL, { raw: 'abc' }],
    ])
  })
})

describe('toZonedTime', () => {
  it('expresses an instant in the given zone with its offset', () => {
    expect(toZonedTime('2026-11-18T08:00:00Z', 'Europe/Madrid')).toBe('2026-11-18T09:00:00+01:00')
    expect(toZonedTime(Date.parse('2026-07-01T08:00:00Z'), 'Europe/Madrid')).toBe('2026-07-01T10:00:00+02:00')
  })

  it('leaves a missing or unreadable value as it is', () => {
    expect(toZonedTime(null, 'UTC')).toBeNull()
    expect(toZonedTime(undefined, 'UTC')).toBeUndefined()
    expect(toZonedTime('not a date', 'UTC')).toBe('not a date')
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockHelmet = vi.fn(() => 'helmet-middleware')
const mockCors = vi.fn(() => 'cors-middleware')
const mockRateLimit = vi.fn(() => 'rate-limiter')
const mockConfig = { security: { corsOrigins: [], trustProxy: '1' } }

vi.mock('helmet', () => ({ default: mockHelmet }))
vi.mock('cors', () => ({ default: mockCors }))
vi.mock('express-rate-limit', () => ({ default: mockRateLimit }))
vi.mock('../config.js', () => ({ default: mockConfig }))

const { setupSecurity, mcpOriginGuard } = await import('./security.js')

describe('setupSecurity', () => {
  let app

  beforeEach(() => {
    vi.clearAllMocks()
    mockConfig.security = { corsOrigins: [], trustProxy: '1' }
    app = {
      set: vi.fn(),
      use: vi.fn(),
      disable: vi.fn(),
    }
  })

  it('sets trust proxy to 1 by default', () => {
    setupSecurity(app)
    expect(app.set).toHaveBeenCalledWith('trust proxy', 1)
  })

  it('disables trust proxy when configured to false (direct client connections)', () => {
    mockConfig.security.trustProxy = 'false'
    setupSecurity(app)
    expect(app.set).toHaveBeenCalledWith('trust proxy', false)
  })

  it('passes named trust proxy presets through', () => {
    mockConfig.security.trustProxy = 'loopback'
    setupSecurity(app)
    expect(app.set).toHaveBeenCalledWith('trust proxy', 'loopback')
  })

  it('applies helmet middleware', () => {
    setupSecurity(app)
    expect(mockHelmet).toHaveBeenCalled()
    expect(app.use).toHaveBeenCalledWith('helmet-middleware')
  })

  it('applies cors middleware allowing any origin when none is configured', () => {
    setupSecurity(app)
    expect(mockCors).toHaveBeenCalledWith({
      origin: '*',
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization', 'MCP-Protocol-Version', 'Mcp-Method', 'Mcp-Name'],
      maxAge: 3600,
    })
    expect(app.use).toHaveBeenCalledWith('cors-middleware')
  })

  it('restricts cors to the configured origins', () => {
    mockConfig.security.corsOrigins = ['https://app.example.com']
    setupSecurity(app)
    expect(mockCors.mock.calls[0][0].origin).toEqual(['https://app.example.com'])
  })

  it('creates a chat rate limiter with 10 req/min', () => {
    setupSecurity(app)
    const chatCall = mockRateLimit.mock.calls[0][0]
    expect(chatCall.windowMs).toBe(60_000)
    expect(chatCall.limit).toBe(10)
    expect(chatCall.standardHeaders).toBe(true)
    expect(chatCall.legacyHeaders).toBe(false)
    expect(chatCall.message).toEqual({ error: 'Too many requests. Please wait a moment.' })
  })

  it('relies on the default IP key generator (no custom keyGenerator)', () => {
    setupSecurity(app)
    for (const call of mockRateLimit.mock.calls) {
      expect(call[0].keyGenerator).toBeUndefined()
    }
  })

  it('creates a general rate limiter with 60 req/min', () => {
    setupSecurity(app)
    const generalCall = mockRateLimit.mock.calls[1][0]
    expect(generalCall.windowMs).toBe(60_000)
    expect(generalCall.limit).toBe(60)
    expect(generalCall.standardHeaders).toBe(true)
    expect(generalCall.legacyHeaders).toBe(false)
    expect(generalCall.message).toEqual({ error: 'Too many requests. Please wait a moment.' })
  })

  it('creates a strict auth rate limiter (10 attempts / 15 min)', () => {
    setupSecurity(app)
    const authCall = mockRateLimit.mock.calls[2][0]
    expect(authCall.windowMs).toBe(15 * 60_000)
    expect(authCall.limit).toBe(10)
    expect(authCall.message).toEqual({ error: 'Too many attempts. Please try again later.' })
  })

  it('applies chat rate limiter to /api/chat', () => {
    setupSecurity(app)
    expect(app.use).toHaveBeenCalledWith('/api/chat', 'rate-limiter')
  })

  it('applies the auth rate limiter to the credential endpoints', () => {
    setupSecurity(app)
    expect(app.use).toHaveBeenCalledWith('/api/auth/login', 'rate-limiter')
    expect(app.use).toHaveBeenCalledWith('/api/admin/bootstrap', 'rate-limiter')
    expect(app.use).toHaveBeenCalledWith('/api/oauth/register', 'rate-limiter')
  })

  it('limits passkey prompts and verifications separately from password attempts', () => {
    mockRateLimit.withImplementation(
      options => ({ ...options }),
      () => setupSecurity(app)
    )

    const paths = ['/api/auth/login', '/api/auth/passkeys/login/options', '/api/auth/passkeys/login/verify']
    const limits = paths.map(path => app.use.mock.calls.find(([route]) => route === path)?.[1])
    expect(new Set(limits).size).toBe(3)
    for (const limiter of limits) expect(limiter).toMatchObject({ windowMs: 15 * 60_000, limit: 10 })
  })

  it('applies general rate limiter to /api/', () => {
    setupSecurity(app)
    expect(app.use).toHaveBeenCalledWith('/api/', 'rate-limiter')
  })

  it('creates an mcp rate limiter with 30 req/min', () => {
    setupSecurity(app)
    const mcpCall = mockRateLimit.mock.calls[3][0]
    expect(mcpCall.windowMs).toBe(60_000)
    expect(mcpCall.limit).toBe(30)
    expect(mcpCall.standardHeaders).toBe(true)
    expect(mcpCall.legacyHeaders).toBe(false)
    expect(mcpCall.message).toEqual({ error: 'Too many requests. Please wait a moment.' })
  })

  it('gives the analytics dashboard its own rate limiter with 300 req/min', () => {
    setupSecurity(app)
    const analyticsCall = mockRateLimit.mock.calls[4][0]
    expect(analyticsCall.windowMs).toBe(60_000)
    expect(analyticsCall.limit).toBe(300)
    expect(analyticsCall.standardHeaders).toBe(true)
    expect(analyticsCall.legacyHeaders).toBe(false)
    expect(analyticsCall.message).toEqual({ error: 'Too many requests. Please wait a moment.' })
    expect(app.use).toHaveBeenCalledWith('/api/analytics', 'rate-limiter')
  })

  it('gives voice mode its own rate limiter with 240 req/min, as every spoken sentence is a request', () => {
    setupSecurity(app)
    const voiceCall = mockRateLimit.mock.calls[5][0]
    expect(voiceCall.windowMs).toBe(60_000)
    expect(voiceCall.limit).toBe(240)
    expect(voiceCall.message).toEqual({ error: 'Too many requests. Please wait a moment.' })
    expect(app.use).toHaveBeenCalledWith('/api/voice/', 'rate-limiter')
  })

  it('gives the video brief deduction its own rate limiter with 20 req/min, as it runs a model', () => {
    setupSecurity(app)

    const suggestionCall = mockRateLimit.mock.calls[6][0]

    expect(mockRateLimit).toHaveBeenCalledTimes(9)

    expect(suggestionCall.windowMs).toBe(60_000)
    expect(suggestionCall.limit).toBe(20)
    expect(suggestionCall.message).toEqual({ error: 'Too many requests. Please wait a moment.' })
    expect(app.use).toHaveBeenCalledWith('/api/videos/brief-suggestion', 'rate-limiter')
  })

  it('keeps analytics and voice requests out of the general rate limiter', () => {
    setupSecurity(app)
    const { skip } = mockRateLimit.mock.calls[1][0]

    expect(skip({ originalUrl: '/api/voice/speech' })).toBe(true)
    expect(skip({ originalUrl: '/api/voice' })).toBe(false)
    expect(skip({ originalUrl: '/api/analytics/cards' })).toBe(true)
    expect(skip({ originalUrl: '/api/analytics/cards/8c1d2e3f-4a5b-4c6d-9e7f-a0b1c2d3e4f5/data' })).toBe(true)
    expect(skip({ originalUrl: '/api/videos' })).toBe(false)
    expect(skip({ originalUrl: '/api/analyticsx' })).toBe(false)
  })

  it('guards /api/mcp with the origin check ahead of its rate limiter', () => {
    setupSecurity(app)
    expect(app.use).toHaveBeenCalledWith('/api/mcp', mcpOriginGuard, 'rate-limiter')
  })

  it('disables x-powered-by header', () => {
    setupSecurity(app)
    expect(app.disable).toHaveBeenCalledWith('x-powered-by')
  })

  it('calls app.use the expected number of times', () => {
    setupSecurity(app)

    expect(app.use).toHaveBeenCalledTimes(13)
  })
})

describe('mcpOriginGuard', () => {
  function makeRes() {
    return { status: vi.fn().mockReturnThis(), json: vi.fn() }
  }

  beforeEach(() => {
    mockConfig.security = { corsOrigins: [], trustProxy: '1' }
  })

  it('lets requests without an Origin header through', () => {
    const res = makeRes()
    const next = vi.fn()

    mcpOriginGuard({ headers: {} }, res, next)

    expect(next).toHaveBeenCalled()
    expect(res.status).not.toHaveBeenCalled()
  })

  it('accepts an origin from the configured list', () => {
    mockConfig.security.corsOrigins = ['https://app.example.com']
    const next = vi.fn()

    mcpOriginGuard({ headers: { origin: 'https://app.example.com' } }, makeRes(), next)

    expect(next).toHaveBeenCalled()
  })

  it('accepts localhost origins when no list is configured', () => {
    const next = vi.fn()

    mcpOriginGuard({ headers: { origin: 'http://localhost:5173' } }, makeRes(), next)
    mcpOriginGuard({ headers: { origin: 'http://127.0.0.1:3001' } }, makeRes(), next)

    expect(next).toHaveBeenCalledTimes(2)
  })

  it('rejects a foreign origin with 403', () => {
    const res = makeRes()
    const next = vi.fn()

    mcpOriginGuard({ headers: { origin: 'https://evil.example.com' } }, res, next)

    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(403)
    expect(res.json).toHaveBeenCalledWith({ error: 'Origin not allowed.' })
  })

  it('rejects an origin outside the configured list', () => {
    mockConfig.security.corsOrigins = ['https://app.example.com']
    const res = makeRes()
    const next = vi.fn()

    mcpOriginGuard({ headers: { origin: 'https://other.example.com' } }, res, next)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('rejects a localhost origin once a list is configured', () => {
    mockConfig.security.corsOrigins = ['https://app.example.com']
    const res = makeRes()
    const next = vi.fn()

    mcpOriginGuard({ headers: { origin: 'http://localhost:5173' } }, res, next)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('rejects a malformed origin', () => {
    const res = makeRes()
    const next = vi.fn()

    mcpOriginGuard({ headers: { origin: 'not a url' } }, res, next)

    expect(res.status).toHaveBeenCalledWith(403)
    expect(next).not.toHaveBeenCalled()
  })
})

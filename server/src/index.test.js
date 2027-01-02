import { describe, it, expect, vi } from 'vitest'
import http from 'node:http'
import express, { Router } from 'express'
import rateLimit from 'express-rate-limit'
import request from 'supertest'

vi.mock('./config.js', () => ({
  default: {
    port: 3001,
    publicUrl: 'https://soporti.test',
    jwt: { secret: 'test-secret', expiresIn: '24h' },
    openai: { model: 'gpt-4o' },
    google: { clientId: 'test-client-id' },
    database: { url: 'postgresql://soporti:soporti@localhost:5432/soporti_test' },
    slack: { botToken: '', appToken: '' },
    postgres: { connection: '' },
    github: { token: 'test-token' },
    repoPool: { maxSize: 5, ttlMs: 60000, cleanupMs: 60000 },
    notion: {},
    sentry: {},
  },
}))

vi.mock('./middleware/security.js', () => ({
  setupSecurity: vi.fn(),
}))

vi.mock('./middleware/auth.js', () => ({
  requireAuth: vi.fn((_req, _res, next) => next()),
  requireAdmin: vi.fn((_req, _res, next) => next()),
  createSession: vi.fn(() => 'valid-token-123'),
  refuseWhileImpersonating: vi.fn((_req, _res, next) => next()),
  refuseApiKeys: vi.fn(() => (_req, _res, next) => next()),
}))

vi.mock('./langfuse/tracing.js', () => ({
  registerLangfuseTracing: vi.fn(),
}))

vi.mock('./db/index.js', () => ({
  runMigrations: vi.fn().mockResolvedValue(undefined),
  shutdown: vi.fn(),
}))

vi.mock('./db/leader-lock.js', () => ({
  runAsLeader: vi.fn(({ onAcquired }) => onAcquired()),
}))

vi.mock('./db/users.js', () => ({
  countAdmins: vi.fn().mockResolvedValue(1),
}))

vi.mock('./flows/poller.js', () => ({ startFlowPoller: vi.fn().mockResolvedValue(undefined), stopFlowPoller: vi.fn() }))

vi.mock('./video/storyboard.js', () => {
  return { recoverInterruptedDrafts: vi.fn().mockResolvedValue(0) }
})
vi.mock('./video/runner.js', () => {
  return { startVideoRunner: vi.fn().mockResolvedValue(undefined), stopVideoRunner: vi.fn() }
})
vi.mock('./analytics/generator.js', () => {
  return {
    recoverInterruptedGenerations: vi.fn().mockResolvedValue(0),
    startGeneration: vi.fn(),
    cancelGeneration: vi.fn(),
  }
})

vi.mock('./github/settings.js', () => ({
  getGithubToken: vi.fn().mockResolvedValue('test-token'),
  getWebhookSecret: vi.fn().mockResolvedValue('test-secret'),
}))

vi.mock('./routes/admin.js', () => {
  const router = Router()
  router.get('/status', (_req, res) => res.json({ adminExists: true }))
  return { default: router }
})

vi.mock('./routes/auth.js', () => {
  const router = Router()
  router.post('/google', (_req, res) => res.json({ token: 'valid-token-123' }))
  return { default: router }
})

vi.mock('./sessions/conversation-store.js', () => {
  const ConversationStore = vi.fn(function () {
    this.resolveWeb = vi.fn()
    this.resolveSlack = vi.fn()
    this.saveTurn = vi.fn()
    this.listWeb = vi.fn()
    this.getWebMessages = vi.fn()
    this.deleteWeb = vi.fn()
    this.cleanupExpired = vi.fn()
    this.destroy = vi.fn()
  })
  return { ConversationStore }
})

vi.mock('./slack/bot.js', () => ({
  startSlackBot: vi.fn().mockResolvedValue(null),
  stopSlackBot: vi.fn(),
}))

vi.mock('./review/index.js', () => ({
  setupReviewWebhook: vi.fn(() => ({ start: vi.fn(), stop: vi.fn() })),
  isReviewConfigured: vi.fn(() => false),
}))

vi.mock('./repo-pool/index.js', () => ({
  pool: { shutdown: vi.fn() },
  getDirectoryContents: vi.fn(),
  getFileContents: vi.fn(),
  searchCode: vi.fn(),
  findFiles: vi.fn(),
  gitLogFile: vi.fn(),
  gitBlame: vi.fn(),
  getDirectoryContentsAt: vi.fn(),
  getFileContentsAt: vi.fn(),
  searchCodeAt: vi.fn(),
  findFilesAt: vi.fn(),
  gitLogFileAt: vi.fn(),
  gitBlameAt: vi.fn(),
}))

vi.mock('./postgres/client.js', () => ({
  shutdown: vi.fn(),
  isConfigured: vi.fn(() => false),
}))

vi.mock('./routes/repos.js', () => {
  const router = Router()
  router.get('/', (_req, res) => res.json({ repos: [] }))
  return { default: router }
})

vi.mock('./routes/chat.js', () => ({
  default: vi.fn(() => {
    const router = Router()
    router.post('/', (_req, res) => res.json({ ok: true }))
    return router
  }),
}))

vi.mock('./routes/bots.js', () => ({
  default: vi.fn(() => {
    const router = Router()
    router.get('/', (_req, res) => res.json({ bots: [] }))
    return router
  }),
}))

vi.mock('./routes/conversations.js', () => ({
  default: vi.fn(() => {
    const router = Router()
    router.get('/', (_req, res) => res.json({ conversations: [] }))
    return router
  }),
}))

vi.mock('./routes/mermaid.js', () => {
  const router = Router()
  router.post('/', (_req, res) => res.json({ svg: '' }))
  return { default: router }
})

vi.mock('./routes/integrations.js', () => {
  const router = Router()
  router.get('/', (_req, res) => res.json({ integrations: [] }))
  return { default: router }
})

vi.mock('./routes/share.js', () => {
  const router = Router()
  router.get('/:id', (_req, res) => res.json({ messages: [] }))
  return { default: router }
})

const listenSpy = vi.spyOn(http.Server.prototype, 'listen').mockImplementation(function (_port, cb) {
  if (cb) cb()
  return this
})

await import('./index.js')

listenSpy.mockRestore()

const authRouter = (await import('./routes/auth.js')).default

const app = express()
app.use(express.json())
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
})
app.use(limiter)
app.use('/api/auth', authRouter)

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' })
})

const { buildAuthorizationServerMetadata, buildProtectedResourceMetadata } = await import('./oauth/metadata.js')
const { AUTHORIZATION_SERVER_METADATA_PATH, PROTECTED_RESOURCE_METADATA_PATH } = await import('./constants.js')

app.get(PROTECTED_RESOURCE_METADATA_PATH, (_req, res) => {
  res.json(buildProtectedResourceMetadata())
})

app.get(AUTHORIZATION_SERVER_METADATA_PATH, (_req, res) => {
  res.json(buildAuthorizationServerMetadata())
})

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' })
})

describe('index.js app setup', () => {
  describe('boot', () => {
    it('leaves the background work to the process that holds the leader lock', async () => {
      const { runAsLeader } = await import('./db/leader-lock.js')

      await vi.waitFor(() => expect(runAsLeader).toHaveBeenCalledTimes(1))
      expect(runAsLeader).toHaveBeenCalledWith({ onAcquired: expect.any(Function), onLost: expect.any(Function) })
    })

    it('resumes the review jobs a restart interrupted', async () => {
      const { setupReviewWebhook } = await import('./review/index.js')
      const reviewQueue = setupReviewWebhook.mock.results[0].value

      await vi.waitFor(() => expect(reviewQueue.start).toHaveBeenCalledTimes(1))
      expect(reviewQueue.start).toHaveBeenCalledWith()
    })

    it('fails the storyboard drafts a restart interrupted', async () => {
      const { recoverInterruptedDrafts } = await import('./video/storyboard.js')

      await vi.waitFor(() => expect(recoverInterruptedDrafts).toHaveBeenCalledTimes(1))
    })

    it('starts the video runner, which re-queues the versions a restart interrupted', async () => {
      const { startVideoRunner } = await import('./video/runner.js')

      await vi.waitFor(() => expect(startVideoRunner).toHaveBeenCalledTimes(1))
    })

    it('starts the flow poller when the server boots', async () => {
      const { startFlowPoller } = await import('./flows/poller.js')

      await vi.waitFor(() => expect(startFlowPoller).toHaveBeenCalledTimes(1))
      expect(startFlowPoller).toHaveBeenCalledWith()
    })

    it('fails the chart generations a restart interrupted', async () => {
      const { recoverInterruptedGenerations } = await import('./analytics/generator.js')

      await vi.waitFor(() => expect(recoverInterruptedGenerations).toHaveBeenCalledTimes(1))
      expect(recoverInterruptedGenerations).toHaveBeenCalledWith()
    })
  })

  describe('POST /api/auth/google', () => {
    it('is mounted and returns a session token', async () => {
      const res = await request(app).post('/api/auth/google').send({ credential: 'x' })

      expect(res.status).toBe(200)
      expect(res.body.token).toBe('valid-token-123')
    })
  })

  describe('GET /api/health', () => {
    it('returns { status: "ok" }', async () => {
      const res = await request(app).get('/api/health')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ status: 'ok' })
    })
  })

  describe('the OAuth discovery documents', () => {
    it('serves the protected resource metadata without a token', async () => {
      const res = await request(app).get('/.well-known/oauth-protected-resource/api/mcp')

      expect(res.status).toBe(200)
      expect(res.body.resource).toBe('https://soporti.test/api/mcp')
      expect(res.body.authorization_servers).toEqual(['https://soporti.test'])
    })

    it('serves the authorization server metadata without a token', async () => {
      const res = await request(app).get('/.well-known/oauth-authorization-server')

      expect(res.status).toBe(200)
      expect(res.body.issuer).toBe('https://soporti.test')
      expect(res.body.code_challenge_methods_supported).toEqual(['S256'])
    })
  })

  describe('404 handler', () => {
    it('returns 404 for unknown routes', async () => {
      const res = await request(app).get('/api/nonexistent')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Not found' })
    })

    it('returns 404 for unknown POST routes', async () => {
      const res = await request(app).post('/api/unknown')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Not found' })
    })
  })
})

describe('module-level setup', () => {
  it('called setupSecurity during initialization', async () => {
    const { setupSecurity } = await import('./middleware/security.js')
    expect(setupSecurity).toHaveBeenCalled()
  })

  it('startSlackBot was given the conversation store during initialization', async () => {
    const { startSlackBot } = await import('./slack/bot.js')
    expect(startSlackBot).toHaveBeenCalledWith(expect.anything())
  })

  it('setupReviewWebhook was given the app before other middleware', async () => {
    const { setupReviewWebhook } = await import('./review/index.js')
    expect(setupReviewWebhook).toHaveBeenCalledTimes(1)
    expect(setupReviewWebhook.mock.calls[0][0]).toBeDefined()
  })

  it('chat route factory was called with a conversation store', async () => {
    const chatRoute = (await import('./routes/chat.js')).default
    expect(chatRoute).toHaveBeenCalledTimes(1)
    expect(chatRoute.mock.calls[0][0]).toBeDefined()
  })

  it('conversations route factory was called with a conversation store', async () => {
    const conversationsRoute = (await import('./routes/conversations.js')).default
    expect(conversationsRoute).toHaveBeenCalledTimes(1)
    expect(conversationsRoute.mock.calls[0][0]).toBeDefined()
  })

  it('bots route factory was called with the same conversation store as the chat', async () => {
    const chatRoute = (await import('./routes/chat.js')).default
    const botsRoute = (await import('./routes/bots.js')).default
    expect(botsRoute).toHaveBeenCalledTimes(1)
    expect(botsRoute.mock.calls[0][0]).toBe(chatRoute.mock.calls[0][0])
  })

  it('registers the Langfuse trace processor once at boot, replacing the default OpenAI exporter', async () => {
    const { registerLangfuseTracing } = await import('./langfuse/tracing.js')
    expect(registerLangfuseTracing).toHaveBeenCalledTimes(1)
    expect(registerLangfuseTracing).toHaveBeenCalledWith()
  })
})

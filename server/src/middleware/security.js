import helmet from 'helmet'
import cors from 'cors'
import rateLimit from 'express-rate-limit'
import config from '../config.js'
import { OAUTH_REGISTER_PATH, PASSKEY_LOGIN_OPTIONS, PASSKEY_LOGIN_VERIFY } from '../constants.js'

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]'])
const ANALYTICS_PATH = '/api/analytics'
const ANALYTICS_REQUESTS_PER_MINUTE = 300
const VOICE_PATH = '/api/voice'
const VOICE_REQUESTS_PER_MINUTE = 240
const OWN_LIMIT_PATHS = [ANALYTICS_PATH, VOICE_PATH]
const VIDEO_BRIEF_SUGGESTION_PATH = '/api/videos/brief-suggestion'
const VIDEO_BRIEF_SUGGESTIONS_PER_MINUTE = 20

function parseTrustProxy(value) {
  if (value === 'false') return false
  if (/^\d+$/.test(value)) return parseInt(value, 10)
  return value
}

function isAllowedOrigin(origin, allowedOrigins) {
  if (allowedOrigins.length > 0) return allowedOrigins.includes(origin)

  try {
    return LOCAL_HOSTNAMES.has(new URL(origin).hostname)
  } catch {
    return false
  }
}

function hasOwnLimit(req) {
  return OWN_LIMIT_PATHS.some(path => req.originalUrl.startsWith(`${path}/`))
}

export function mcpOriginGuard(req, res, next) {
  const origin = req.headers.origin

  if (!origin) return next()
  if (isAllowedOrigin(origin, config.security.corsOrigins)) return next()

  res.status(403).json({ error: 'Origin not allowed.' })
}

export function setupSecurity(app) {
  app.set('trust proxy', parseTrustProxy(config.security.trustProxy))

  app.use(helmet())

  if (config.security.corsOrigins.length === 0 && process.env.NODE_ENV === 'production') {
    console.warn(
      '[security] CORS_ORIGIN is not set: the API accepts requests from any browser origin. ' +
        'This is fine when the client is served from the same origin (e.g. docker-compose.prod.yml); ' +
        'set CORS_ORIGIN to the client origin when the frontend lives on a different domain.'
    )
  }

  app.use(
    cors({
      origin: config.security.corsOrigins.length > 0 ? config.security.corsOrigins : '*',
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'Authorization', 'MCP-Protocol-Version', 'Mcp-Method', 'Mcp-Name'],
      maxAge: 3600,
    })
  )

  const chatLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment.' },
  })

  const generalLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: hasOwnLimit,
    message: { error: 'Too many requests. Please wait a moment.' },
  })

  const authLimits = {
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many attempts. Please try again later.' },
  }
  const authLimiter = rateLimit(authLimits)

  const mcpLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment.' },
  })

  const analyticsLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: ANALYTICS_REQUESTS_PER_MINUTE,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment.' },
  })

  const voiceLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: VOICE_REQUESTS_PER_MINUTE,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment.' },
  })

  const briefSuggestionLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: VIDEO_BRIEF_SUGGESTIONS_PER_MINUTE,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment.' },
  })

  app.use('/api/chat', chatLimiter)
  app.use('/api/auth/login', authLimiter)
  app.use(PASSKEY_LOGIN_OPTIONS, rateLimit(authLimits))
  app.use(PASSKEY_LOGIN_VERIFY, rateLimit(authLimits))
  app.use('/api/admin/bootstrap', authLimiter)
  app.use(OAUTH_REGISTER_PATH, authLimiter)
  app.use('/api/mcp', mcpOriginGuard, mcpLimiter)
  app.use(ANALYTICS_PATH, analyticsLimiter)
  app.use(`${VOICE_PATH}/`, voiceLimiter)
  app.use(VIDEO_BRIEF_SUGGESTION_PATH, briefSuggestionLimiter)
  app.use('/api/', generalLimiter)

  app.disable('x-powered-by')
}

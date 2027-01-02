import jwt from 'jsonwebtoken'
import config from '../config.js'
import { hashApiKey, isApiKeyToken } from '../auth/api-key.js'
import { runAsImpersonation } from '../auth/impersonation.js'
import {
  MCP_ENDPOINT_PATH,
  MS_PER_SECOND,
  OAUTH_AUTHORIZE_PATH,
  OAUTH_REGISTER_PATH,
  OAUTH_TOKEN_PATH,
  PASSKEY_LOGIN_OPTIONS,
  PASSKEY_LOGIN_VERIFY,
} from '../constants.js'
import { findActiveApiKeyByHash, touchApiKeyLastUsed } from '../db/api-keys.js'
import { findUserById } from '../db/users.js'
import { protectedResourceMetadataUrl } from '../oauth/metadata.js'
import { verifyAccessToken } from '../oauth/tokens.js'

const IMPERSONATION_SESSION_TTL = '1h'
const IMPERSONATION_ENDED = 'This impersonation session has ended. Open the user from /admin again.'
const IMPERSONATION_REFUSED = 'This is not available while you are viewing Soporti as another user.'

function sessionClaims(user) {
  return { id: user.id, email: user.email, name: user.name, role: user.role ?? 'user' }
}

function signSession(claims, expiresIn) {
  return jwt.sign(claims, config.jwt.secret, { expiresIn })
}

export function createSession(user, authenticatedAt = Math.floor(Date.now() / MS_PER_SECOND)) {
  return signSession({ ...sessionClaims(user), auth_time: authenticatedAt }, config.jwt.expiresIn)
}

export function createImpersonationSession(user, impersonator) {
  const act = { id: impersonator.id, email: impersonator.email }

  return signSession({ ...sessionClaims(user), act }, IMPERSONATION_SESSION_TTL)
}

function readImpersonator(act) {
  if (!Number.isInteger(act?.id)) return null

  return { id: act.id, email: act.email ?? null }
}

function readSession(token) {
  try {
    const payload = jwt.verify(token, config.jwt.secret, { algorithms: ['HS256'] })
    if (!payload.id) return null

    return {
      user: sessionClaims(payload),
      impersonator: readImpersonator(payload.act),
      authenticatedAt: payload.auth_time ?? 0,
    }
  } catch {
    return null
  }
}

export function getSessionUser(token) {
  return readSession(token)?.user ?? null
}

const PUBLIC_ROUTES = [
  { method: 'POST', path: '/api/auth/google' },
  { method: 'POST', path: '/api/auth/google/code' },
  { method: 'POST', path: '/api/auth/login' },
  { method: 'POST', path: PASSKEY_LOGIN_OPTIONS },
  { method: 'POST', path: PASSKEY_LOGIN_VERIFY },
  { method: 'GET', path: '/api/auth/methods' },
  { method: 'GET', path: '/api/health' },
  { method: 'GET', path: '/api/admin/status' },
  { method: 'POST', path: '/api/admin/bootstrap' },
  { method: 'GET', path: OAUTH_AUTHORIZE_PATH },
  { method: 'POST', path: OAUTH_REGISTER_PATH },
  { method: 'POST', path: OAUTH_TOKEN_PATH },
]

function unauthorized(req, res, error) {
  if (req.path === MCP_ENDPOINT_PATH) {
    res.set('WWW-Authenticate', `Bearer resource_metadata="${protectedResourceMetadataUrl()}"`)
  }

  return res.status(401).json({ error })
}

async function resolveApiKey(token) {
  const row = await findActiveApiKeyByHash(hashApiKey(token))
  if (!row) return null

  await touchApiKeyLastUsed(row.id)

  return {
    user: { id: row.userId, email: row.email, name: row.name, role: row.role ?? 'user' },
    apiKey: { id: row.id, sources: Array.isArray(row.sources) ? row.sources : [] },
  }
}

async function resolveAccessToken(userId) {
  const owner = await findUserById(userId)
  if (!owner) return null

  return { user: { id: owner.id, email: owner.email, name: owner.name, role: owner.role ?? 'user' } }
}

function isPublicRequest(req) {
  if (req.method === 'GET' && req.path.startsWith('/api/share/')) return true

  return PUBLIC_ROUTES.some(route => route.method === req.method && route.path === req.path)
}

async function authenticateApiKey(token, req, res, next) {
  try {
    const resolved = await resolveApiKey(token)
    if (!resolved) return unauthorized(req, res, 'Invalid or revoked API key.')

    req.user = resolved.user
    req.apiKey = resolved.apiKey
    return next()
  } catch (err) {
    return next(err)
  }
}

async function authenticateAccessToken(accessToken, req, res, next) {
  if (req.path !== MCP_ENDPOINT_PATH) {
    return unauthorized(req, res, 'This access token is only valid for the MCP endpoint.')
  }

  try {
    const resolved = await resolveAccessToken(accessToken.userId)
    if (!resolved) return unauthorized(req, res, 'The account behind this access token no longer exists.')

    req.user = resolved.user
    return next()
  } catch (err) {
    return next(err)
  }
}

async function authenticateImpersonation({ user, impersonator }, req, res, next) {
  try {
    const admin = await findUserById(impersonator.id)
    if (admin?.role !== 'admin') return unauthorized(req, res, IMPERSONATION_ENDED)

    req.user = user
    req.impersonator = impersonator
    return runAsImpersonation(impersonator, next)
  } catch (err) {
    return next(err)
  }
}

export async function requireAuth(req, res, next) {
  if (isPublicRequest(req)) return next()

  const authHeader = req.headers.authorization
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return unauthorized(req, res, 'Authentication required.')
  }

  const token = authHeader.slice(7)
  if (isApiKeyToken(token)) return authenticateApiKey(token, req, res, next)

  const accessToken = verifyAccessToken(token)
  if (accessToken) return authenticateAccessToken(accessToken, req, res, next)

  const session = readSession(token)
  if (!session) return unauthorized(req, res, 'Invalid or expired token.')
  if (session.impersonator) return authenticateImpersonation(session, req, res, next)

  req.user = session.user
  req.authenticatedAt = session.authenticatedAt
  next()
}

export function refuseWhileImpersonating(req, res, next) {
  if (req.impersonator) return res.status(403).json({ error: IMPERSONATION_REFUSED })

  next()
}

export function refuseApiKeys(error) {
  return function refuseApiKey(req, res, next) {
    if (req.apiKey) return res.status(403).json({ error })

    next()
  }
}

export async function requireAdmin(req, res, next) {
  try {
    const user = req.user ? await findUserById(req.user.id) : null
    if (!user || user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required.' })
    }
    next()
  } catch (err) {
    next(err)
  }
}

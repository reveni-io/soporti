import { Router } from 'express'
import { getAllowedDomains } from '../auth/allowed-domains.js'
import { getAuthMethods } from '../auth/auth-methods.js'
import { isGoogleDomainAllowed } from '../auth/google.js'
import { getGoogleClientId } from '../auth/google-settings.js'
import {
  loginOptions,
  parseAssertion,
  parseRegistration,
  registrationOptions,
  verifyAssertion,
} from '../auth/passkeys.js'
import config from '../config.js'
import { MAX_PASSKEY_NAME_LENGTH, MAX_PASSKEYS_PER_USER, MS_PER_SECOND, UUID_RE } from '../constants.js'
import {
  consumeChallenge,
  createPasskey,
  deletePasskey,
  findPasskey,
  getPasskeyAccount,
  listCredentialIds,
  listPasskeys,
  recordPasskeyUse,
  saveChallenge,
} from '../db/passkeys.js'
import { publicUser, touchLastLogin } from '../db/users.js'
import { createSession, refuseWhileImpersonating } from '../middleware/auth.js'

const router = Router()
const RECENT_SIGN_IN_SECONDS = 10 * 60
const LOGIN_FAILED = 'Could not verify the passkey. Please try again.'
const REGISTRATION_FAILED = 'Could not register the passkey. Please try again.'
const LIMIT_REACHED = `You can only have ${MAX_PASSKEYS_PER_USER} passkeys.`
const ACCOUNT_MISSING = 'The account behind this session no longer exists.'
const ERROR_CODE_RE = /^[A-Z0-9_]{1,64}$/

function fail(res, message, cause) {
  const code = cause?.cause?.code ?? cause?.code
  const err = new Error()
  if (typeof code === 'string' && ERROR_CODE_RE.test(code)) err.code = code
  Error.captureStackTrace(err, fail)

  console.error(`${message}:`, err)
  return res.status(500).json({ error: `${message}.` })
}

function recentlySignedIn(req) {
  const age = Math.floor(Date.now() / MS_PER_SECOND) - req.authenticatedAt

  return age >= 0 && age <= RECENT_SIGN_IN_SECONDS
}

function requireRecentSignIn(req, res, next) {
  if (!recentlySignedIn(req)) return res.status(403).json({ error: 'Sign in again before managing passkeys.' })

  next()
}

function parseName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > MAX_PASSKEY_NAME_LENGTH) {
    return { error: `Enter a passkey name of up to ${MAX_PASSKEY_NAME_LENGTH} characters.` }
  }

  return { value: name }
}

async function canRemoveLastPasskey(userId) {
  const [account, methods] = await Promise.all([getPasskeyAccount(userId), getAuthMethods()])
  if (!methods.passkey || !account?.email) return true
  if (account.hasPassword && (methods.password || account.role === 'admin')) return true
  if (!account.hasGoogle || !methods.google || !(await getGoogleClientId())) return false

  return isGoogleDomainAllowed(account.email, await getAllowedDomains())
}

router.use(async (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (req.method !== 'POST') return next()

  const { passkeyOrigin } = config.security
  if (!passkeyOrigin || req.get('Origin') !== passkeyOrigin) {
    return res.status(403).json({ error: 'Passkeys are unavailable at this address.' })
  }

  try {
    const methods = await getAuthMethods()
    if (!methods.passkey) return res.status(403).json({ error: 'Passkey sign-in is disabled.' })

    next()
  } catch (err) {
    fail(res, 'Failed to read the sign-in methods', err)
  }
})

router.post('/login/options', async (_req, res) => {
  try {
    const options = loginOptions(config.security.passkeyOrigin)
    await saveChallenge(options.challenge)

    res.json({ options })
  } catch (err) {
    fail(res, 'Failed to start passkey sign-in', err)
  }
})

router.post('/login/verify', async (req, res) => {
  const assertion = parseAssertion(req.body?.credential, config.security.passkeyOrigin)
  if (!assertion) return res.status(401).json({ error: LOGIN_FAILED })

  try {
    if (!(await consumeChallenge(assertion.challenge))) return res.status(401).json({ error: LOGIN_FAILED })

    const passkey = await findPasskey(assertion.credentialId)
    if (!passkey || !verifyAssertion(assertion, passkey)) return res.status(401).json({ error: LOGIN_FAILED })
    if (!(await recordPasskeyUse(passkey, assertion.counter))) return res.status(401).json({ error: LOGIN_FAILED })

    await touchLastLogin(passkey.user.id)
    res.json({ token: createSession(passkey.user), user: publicUser(passkey.user) })
  } catch (err) {
    fail(res, 'Failed to complete login', err)
  }
})

router.use(refuseWhileImpersonating)
router.use((req, res, next) => {
  if (req.apiKey) return res.status(403).json({ error: 'API keys cannot manage passkeys.' })

  next()
})

router.get('/', async (req, res) => {
  try {
    const [passkeys, methods] = await Promise.all([listPasskeys(req.user.id), getAuthMethods()])
    const enabled = Boolean(methods.passkey && config.security.passkeyOrigin)

    res.json({ passkeys, enabled, requiresSignIn: !recentlySignedIn(req) })
  } catch (err) {
    fail(res, 'Failed to load passkeys', err)
  }
})

router.post('/register/options', requireRecentSignIn, async (req, res) => {
  const userId = req.user.id

  try {
    const [account, ids] = await Promise.all([getPasskeyAccount(userId), listCredentialIds(userId)])
    if (!account?.email) return res.status(401).json({ error: ACCOUNT_MISSING })
    if (ids.length >= MAX_PASSKEYS_PER_USER) return res.status(422).json({ error: LIMIT_REACHED })

    const options = registrationOptions(config.security.passkeyOrigin, account, ids)
    await saveChallenge(options.challenge, userId)

    res.json({ options })
  } catch (err) {
    fail(res, 'Failed to start passkey registration', err)
  }
})

router.post('/register/verify', async (req, res) => {
  const { error, value: name } = parseName(req.body?.name)
  if (error) return res.status(400).json({ error })

  const registration = parseRegistration(req.body?.credential, config.security.passkeyOrigin)
  if (!registration) return res.status(400).json({ error: REGISTRATION_FAILED })

  try {
    const { challenge, ...credential } = registration
    if (!(await consumeChallenge(challenge, req.user.id))) return res.status(400).json({ error: REGISTRATION_FAILED })

    const { passkey, limitReached } = await createPasskey(req.user.id, { ...credential, name })
    if (limitReached) return res.status(422).json({ error: LIMIT_REACHED })
    if (!passkey) return res.status(409).json({ error: 'This passkey is already registered.' })

    res.status(201).json({ passkey })
  } catch (err) {
    fail(res, 'Failed to save the passkey', err)
  }
})

router.delete('/:id', requireRecentSignIn, async (req, res) => {
  if (!UUID_RE.test(req.params.id)) return res.status(400).json({ error: 'Invalid passkey ID.' })

  try {
    const canRemoveLast = await canRemoveLastPasskey(req.user.id)
    const { deleted, lastPasskey } = await deletePasskey(req.user.id, req.params.id.toLowerCase(), canRemoveLast)
    if (lastPasskey)
      return res.status(409).json({ error: 'Add another passkey first. This is your only sign-in method.' })
    if (!deleted) return res.status(404).json({ error: 'Passkey not found.' })

    res.json({ ok: true })
  } catch (err) {
    fail(res, 'Failed to remove the passkey', err)
  }
})

export default router

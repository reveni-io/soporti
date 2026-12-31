import { Router, raw } from 'express'
import {
  getCartesiaVoice,
  getSpeechProviderId,
  getVoice,
  isCartesiaConfigured,
  isVoiceEnabled,
  parseCartesiaApiKey,
  parseVoice,
  parseVoiceEnabled,
  setCartesiaApiKey,
  setCartesiaVoice,
  setSpeechProviderId,
  setVoice,
  setVoiceEnabled,
} from '../voice/settings.js'
import { findVoice, getVoiceReadiness, listVoices, previewVoice } from '../voice/client.js'
import { SpeechProviderError } from '../voice/speech-error.js'
import {
  CARTESIA_SPEECH_PROVIDER,
  getSpeechProvider,
  isKnownSpeechProvider,
  listSpeechProviders,
} from '../voice/registry.js'
import { deleteVoiceAvatar, getVoiceAvatarInfo, saveVoiceAvatar } from '../db/voice-avatars.js'
import { MAX_VOICE_AVATAR_BYTES, MAX_VOICE_AVATAR_MB, VOICE_OPTIONS } from '../constants.js'

const router = Router()

const GLB_MAGIC = 'glTF'
const GLB_HEADER_BYTES = 12
const AVATAR_CONTENT_TYPES = ['model/gltf-binary', 'application/octet-stream']
const NOT_GLB_ERROR = 'The avatar must be a binary glTF (.glb) file.'
const VOICE_ID_RE = /^[A-Za-z0-9_-]{1,100}$/
const LANGUAGE_RE = /^[a-z]{2}(?:[-_][A-Za-z]{2})?$/
const MAX_SEARCH_CHARS = 100
const VOICE_CHECK_TIMEOUT_MS = 5_000
const PREVIEW_TIMEOUT_MS = 30_000

function describeAvatar(info) {
  return info ? { bytes: info.bytes, updatedAt: info.updatedAt } : null
}

function parseSpeechProvider(value) {
  if (!isKnownSpeechProvider(value)) return { error: 'That is not a supported voice provider.' }

  return { value }
}

function queryText(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function parseVoiceFilters(query) {
  const provider = parseSpeechProvider(query.provider)

  if (provider.error) return provider

  const search = queryText(query.q)
  const language = queryText(query.language)
  const cursor = queryText(query.cursor)

  if (search.length > MAX_SEARCH_CHARS) return { error: `The search is too long (max ${MAX_SEARCH_CHARS} characters).` }
  if (language && !LANGUAGE_RE.test(language)) return { error: 'Invalid language.' }
  if (cursor && !VOICE_ID_RE.test(cursor)) return { error: 'Invalid page cursor.' }

  return { value: { providerId: provider.value, filters: { query: search, language, cursor } } }
}

function parseVoiceId(value) {
  if (typeof value !== 'string' || !VOICE_ID_RE.test(value)) return { error: 'Invalid voice ID.' }

  return { value }
}

function sendProviderFailure(res, err, action) {
  console.error(`Failed to ${action}:`, err)

  if (err instanceof SpeechProviderError) return res.status(502).json({ error: err.message })

  res.status(500).json({ error: `Failed to ${action}.` })
}

async function isCartesiaVoiceMissing(voice) {
  try {
    const found = await findVoice(CARTESIA_SPEECH_PROVIDER, voice.id, {
      signal: AbortSignal.timeout(VOICE_CHECK_TIMEOUT_MS),
    })

    return found === null
  } catch (err) {
    console.error('Failed to check the Cartesia voice:', err)
    return false
  }
}

async function describeCartesia() {
  const [keyConfigured, voice] = await Promise.all([isCartesiaConfigured(), getCartesiaVoice()])
  const voiceMissing = keyConfigured && Boolean(voice) && (await isCartesiaVoiceMissing(voice))

  return { keyConfigured, voice, voiceMissing }
}

function parseAvatar(body) {
  if (!Buffer.isBuffer(body)) return { error: NOT_GLB_ERROR }

  const avatar = Buffer.from(body)
  if (avatar.length < GLB_HEADER_BYTES || avatar.toString('ascii', 0, GLB_MAGIC.length) !== GLB_MAGIC) {
    return { error: NOT_GLB_ERROR }
  }

  return { value: avatar }
}

router.get('/', async (_req, res) => {
  try {
    const [enabled, readiness, providerId, voice, cartesia, avatar] = await Promise.all([
      isVoiceEnabled(),
      getVoiceReadiness(),
      getSpeechProviderId(),
      getVoice(),
      describeCartesia(),
      getVoiceAvatarInfo(),
    ])

    res.json({
      enabled,
      configured: readiness.listeningConfigured && readiness.speechConfigured,
      listeningConfigured: readiness.listeningConfigured,
      speechConfigured: readiness.speechConfigured,
      supported: readiness.speechSupported,
      provider: getSpeechProvider(providerId).id,
      providers: listSpeechProviders(),
      voice,
      voices: VOICE_OPTIONS,
      cartesia,
      avatar: describeAvatar(avatar),
      maxAvatarMb: MAX_VOICE_AVATAR_MB,
    })
  } catch (err) {
    console.error('Failed to load the voice settings:', err)
    res.status(500).json({ error: 'Failed to load the voice settings.' })
  }
})

router.put('/enabled', async (req, res) => {
  const { error, value } = parseVoiceEnabled(req.body?.enabled)
  if (error) return res.status(400).json({ error })

  try {
    await setVoiceEnabled(value)
    res.json({ enabled: value })
  } catch (err) {
    console.error('Failed to save whether voice mode is on:', err)
    res.status(500).json({ error: 'Failed to save whether voice mode is on.' })
  }
})

router.put('/provider', async (req, res) => {
  const { error, value } = parseSpeechProvider(req.body?.provider)
  if (error) return res.status(400).json({ error })

  try {
    await setSpeechProviderId(value)
    res.json({ provider: value })
  } catch (err) {
    console.error('Failed to save the voice provider:', err)
    res.status(500).json({ error: 'Failed to save the voice provider.' })
  }
})

router.put('/cartesia/key', async (req, res) => {
  const { error, value } = parseCartesiaApiKey(req.body?.key)
  if (error) return res.status(400).json({ error })

  try {
    await setCartesiaApiKey(value)
    res.json({ keyConfigured: value.length > 0 })
  } catch (err) {
    console.error('Failed to save the Cartesia API key:', err)
    res.status(500).json({ error: 'Failed to save the Cartesia API key.' })
  }
})

router.get('/voices', async (req, res) => {
  const { error, value } = parseVoiceFilters(req.query)

  if (error) return res.status(400).json({ error })

  try {
    res.json(await listVoices(value.providerId, value.filters))
  } catch (err) {
    sendProviderFailure(res, err, 'list the voices')
  }
})

router.get('/voices/:id/preview', async (req, res) => {
  const provider = parseSpeechProvider(req.query.provider)
  const voiceId = parseVoiceId(req.params.id)

  if (provider.error) return res.status(400).json({ error: provider.error })
  if (voiceId.error) return res.status(400).json({ error: voiceId.error })

  try {
    const signal = AbortSignal.timeout(PREVIEW_TIMEOUT_MS)
    const preview = await previewVoice(provider.value, voiceId.value, { signal, userId: req.user.id })

    if (!preview) return res.status(404).json({ error: 'That voice does not exist.' })

    res.setHeader('Content-Type', preview.contentType)
    res.setHeader('Cache-Control', 'no-store')
    res.send(preview.audio)
  } catch (err) {
    sendProviderFailure(res, err, 'play the voice')
  }
})

router.put('/cartesia/voice', async (req, res) => {
  const { error, value } = parseVoiceId(req.body?.id)

  if (error) return res.status(400).json({ error })

  try {
    const voice = await findVoice(CARTESIA_SPEECH_PROVIDER, value)

    if (!voice) return res.status(404).json({ error: 'Cartesia has no voice with that ID.' })

    const saved = { id: voice.id, name: voice.name, language: voice.language }

    await setCartesiaVoice(saved)
    res.json({ voice: saved })
  } catch (err) {
    sendProviderFailure(res, err, 'save the Cartesia voice')
  }
})

router.put('/voice', async (req, res) => {
  const { error, value } = parseVoice(req.body?.voice)
  if (error) return res.status(400).json({ error })

  try {
    await setVoice(value)
    res.json({ voice: value })
  } catch (err) {
    console.error('Failed to save the voice:', err)
    res.status(500).json({ error: 'Failed to save the voice.' })
  }
})

router.put('/avatar', raw({ type: AVATAR_CONTENT_TYPES, limit: MAX_VOICE_AVATAR_BYTES }), async (req, res) => {
  const { error, value } = parseAvatar(req.body)
  if (error) return res.status(400).json({ error })

  try {
    const saved = await saveVoiceAvatar(value)
    res.json({ avatar: describeAvatar(saved) })
  } catch (err) {
    console.error('Failed to save the avatar:', err)
    res.status(500).json({ error: 'Failed to save the avatar.' })
  }
})

router.delete('/avatar', async (_req, res) => {
  try {
    await deleteVoiceAvatar()
    res.json({ avatar: null })
  } catch (err) {
    console.error('Failed to delete the avatar:', err)
    res.status(500).json({ error: 'Failed to delete the avatar.' })
  }
})

export default router

import { Router, raw } from 'express'
import {
  getCartesiaApiKey,
  getCartesiaVoice,
  getSpeechProviderId,
  getVoice,
  isVoiceEnabled,
  parseCartesiaApiKey,
  parseVoice,
  parseVoiceEnabled,
  setCartesiaApiKey,
  setSpeechProviderId,
  setVoice,
  setVoiceEnabled,
} from '../voice/settings.js'
import { getVoiceReadiness } from '../voice/client.js'
import { getSpeechProvider, isKnownSpeechProvider, listSpeechProviders } from '../voice/registry.js'
import { deleteVoiceAvatar, getVoiceAvatarInfo, saveVoiceAvatar } from '../db/voice-avatars.js'
import { MAX_VOICE_AVATAR_BYTES, MAX_VOICE_AVATAR_MB, VOICE_OPTIONS } from '../constants.js'

const router = Router()

const GLB_MAGIC = 'glTF'
const GLB_HEADER_BYTES = 12
const AVATAR_CONTENT_TYPES = ['model/gltf-binary', 'application/octet-stream']
const NOT_GLB_ERROR = 'The avatar must be a binary glTF (.glb) file.'

function describeAvatar(info) {
  return info ? { bytes: info.bytes, updatedAt: info.updatedAt } : null
}

function parseSpeechProvider(value) {
  if (!isKnownSpeechProvider(value)) return { error: 'That is not a supported voice provider.' }

  return { value }
}

async function describeCartesia() {
  const [apiKey, voice] = await Promise.all([getCartesiaApiKey(), getCartesiaVoice()])

  return { keyConfigured: Boolean(apiKey), voice }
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

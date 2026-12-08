import { Router, raw } from 'express'
import {
  getVoice,
  hasSpeechCredentials,
  isVoiceEnabled,
  parseVoice,
  parseVoiceEnabled,
  setVoice,
  setVoiceEnabled,
} from '../voice/settings.js'
import { isReadAloudSupported } from '../voice/realtime-speech.js'
import { deleteVoiceAvatar, getVoiceAvatarInfo, saveVoiceAvatar } from '../db/voice-avatars.js'
import { MAX_VOICE_AVATAR_BYTES, MAX_VOICE_AVATAR_MB, VOICE_OPTIONS } from '../constants.js'

const router = Router()

const GLB_MAGIC = 'glTF'
const GLB_HEADER_BYTES = 12
const AVATAR_CONTENT_TYPES = ['model/gltf-binary', 'application/octet-stream']

function describeAvatar(info) {
  return info ? { bytes: info.bytes, updatedAt: info.updatedAt } : null
}

function isGlb(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= GLB_HEADER_BYTES && buffer.toString('ascii', 0, 4) === GLB_MAGIC
}

router.get('/', async (_req, res) => {
  try {
    const [enabled, configured, voice, avatar] = await Promise.all([
      isVoiceEnabled(),
      hasSpeechCredentials(),
      getVoice(),
      getVoiceAvatarInfo(),
    ])

    res.json({
      enabled,
      configured,
      supported: isReadAloudSupported(),
      voice,
      voices: VOICE_OPTIONS,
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
  if (!isGlb(req.body)) return res.status(400).json({ error: 'The avatar must be a binary glTF (.glb) file.' })

  try {
    const saved = await saveVoiceAvatar(req.body)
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

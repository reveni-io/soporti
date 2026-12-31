import { Router, raw } from 'express'
import { isSpeechReady, isVoiceAvailable, prepareSpeech, synthesizeSpeech, transcribeSpeech } from '../voice/client.js'
import { getVoiceAvatar, getVoiceAvatarInfo } from '../db/voice-avatars.js'
import { MAX_SPEECH_CHARS, MAX_VOICE_AUDIO_BYTES, SPEECH_SAMPLE_RATE } from '../constants.js'

const router = Router()

const AUDIO_EXTENSIONS = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'mp4',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
}
const UNAVAILABLE_ERROR =
  'Voice mode is not available. An admin has to turn it on in /admin → Voice, with an OpenAI API key in /admin → LLM to listen and a voice provider ready to speak.'
const EMPTY_RECORDING_ERROR = 'The recording is empty.'
const SPEECH_CONTENT_TYPE = `audio/pcm;rate=${SPEECH_SAMPLE_RATE}`
const AVATAR_CONTENT_TYPE = 'model/gltf-binary'

function baseMimeType(header) {
  return String(header || '')
    .split(';')[0]
    .trim()
    .toLowerCase()
}

function parseRecording(body) {
  if (!Buffer.isBuffer(body)) return { error: EMPTY_RECORDING_ERROR }

  const recording = Buffer.from(body)
  if (recording.length === 0) return { error: EMPTY_RECORDING_ERROR }

  return { value: recording }
}

function parseSpeechText(value) {
  if (typeof value !== 'string' || value.trim().length === 0) return { error: 'A "text" string is required.' }

  const text = value.trim()
  if (text.length > MAX_SPEECH_CHARS) return { error: `The text is too long (max ${MAX_SPEECH_CHARS} characters).` }

  return { value: text }
}

function abortOnDisconnect(res) {
  const controller = new AbortController()
  res.on('close', () => {
    if (!res.writableEnded) controller.abort()
  })

  return controller.signal
}

router.get('/', async (_req, res) => {
  try {
    const [available, speechReady, avatar] = await Promise.all([
      isVoiceAvailable(),
      isSpeechReady(),
      getVoiceAvatarInfo(),
    ])

    res.json({ voice: { available, speechReady, avatarVersion: avatar?.sha256 ?? null } })
  } catch (err) {
    console.error('Failed to load the voice settings:', err)
    res.status(500).json({ error: 'Failed to load the voice settings.' })
  }
})

router.post(
  '/transcriptions',
  raw({ type: Object.keys(AUDIO_EXTENSIONS), limit: MAX_VOICE_AUDIO_BYTES }),
  async (req, res) => {
    const mimeType = baseMimeType(req.headers['content-type'])
    const extension = AUDIO_EXTENSIONS[mimeType]
    if (!extension) return res.status(400).json({ error: 'Unsupported audio format.' })
    const recording = parseRecording(req.body)
    if (recording.error) return res.status(400).json({ error: recording.error })

    try {
      if (!(await isVoiceAvailable())) return res.status(422).json({ error: UNAVAILABLE_ERROR })

      prepareSpeech().catch(err => console.error('Failed to prepare the voice:', err))
      const text = await transcribeSpeech({ audio: recording.value, mimeType, extension, userId: req.user.id })
      res.json({ text })
    } catch (err) {
      console.error('Failed to transcribe the recording:', err)
      res.status(500).json({ error: 'Failed to transcribe the recording.' })
    }
  }
)

function startAudio(res) {
  if (res.headersSent) return

  res.setHeader('Content-Type', SPEECH_CONTENT_TYPE)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()
}

function sendAudio(res, chunk) {
  startAudio(res)
  res.write(chunk)
}

router.post('/speech', async (req, res) => {
  const { error, value } = parseSpeechText(req.body?.text)
  if (error) return res.status(400).json({ error })

  try {
    if (!(await isVoiceAvailable())) return res.status(422).json({ error: UNAVAILABLE_ERROR })

    await synthesizeSpeech(value, {
      signal: abortOnDisconnect(res),
      onAudio: chunk => sendAudio(res, chunk),
      userId: req.user.id,
    })
    startAudio(res)
    res.end()
  } catch (err) {
    if (err.name === 'AbortError') return
    console.error('Failed to synthesize the speech:', err)
    if (res.headersSent) return res.destroy()
    if (err.userMessage) return res.status(502).json({ error: err.userMessage })

    res.status(500).json({ error: 'Failed to synthesize the speech.' })
  }
})

router.get('/avatar', async (_req, res) => {
  try {
    const avatar = await getVoiceAvatar()
    if (!avatar) return res.status(404).json({ error: 'No avatar has been uploaded.' })

    res.setHeader('Content-Type', AVATAR_CONTENT_TYPE)
    res.setHeader('Cache-Control', 'private, no-cache')
    res.setHeader('ETag', `"${avatar.sha256}"`)
    res.send(avatar.data)
  } catch (err) {
    console.error('Failed to load the avatar:', err)
    res.status(500).json({ error: 'Failed to load the avatar.' })
  }
})

export default router

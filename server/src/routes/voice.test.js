import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const transcribeSpeech = vi.fn()
const synthesizeSpeech = vi.fn()
const prepareSpeech = vi.fn()
const isVoiceAvailable = vi.fn()
const isSpeechReady = vi.fn()
vi.mock('../voice/client.js', () => ({
  transcribeSpeech,
  synthesizeSpeech,
  prepareSpeech,
  isVoiceAvailable,
  isSpeechReady,
}))

const getVoiceAvatar = vi.fn()
const getVoiceAvatarInfo = vi.fn()
vi.mock('../db/voice-avatars.js', () => ({ getVoiceAvatar, getVoiceAvatarInfo }))

const { default: voiceRouter } = await import('./voice.js')

const app = express()
app.use(express.json())
app.use((req, _res, next) => {
  req.user = { id: 7 }
  next()
})
app.use('/api/voice', voiceRouter)

function collectBinary(response, done) {
  const chunks = []
  response.on('data', chunk => chunks.push(chunk))
  response.on('end', () => done(null, Buffer.concat(chunks)))
}

beforeEach(() => {
  vi.clearAllMocks()
  isVoiceAvailable.mockResolvedValue(true)
  isSpeechReady.mockResolvedValue(true)
  prepareSpeech.mockResolvedValue(undefined)
  getVoiceAvatarInfo.mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('GET /api/voice', () => {
  it('reports whether voice mode is available, whether a voice can speak and the avatar version', async () => {
    getVoiceAvatarInfo.mockResolvedValue({ sha256: 'abc123', bytes: 10, updatedAt: new Date() })

    const res = await request(app).get('/api/voice')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ voice: { available: true, speechReady: true, avatarVersion: 'abc123' } })
  })

  it('reports that voice mode is unavailable and that no avatar was uploaded', async () => {
    isVoiceAvailable.mockResolvedValue(false)

    const res = await request(app).get('/api/voice')

    expect(res.body).toEqual({ voice: { available: false, speechReady: true, avatarVersion: null } })
  })

  it('reports that no voice can speak when none is set up', async () => {
    isVoiceAvailable.mockResolvedValue(false)
    isSpeechReady.mockResolvedValue(false)

    const res = await request(app).get('/api/voice')

    expect(res.body.voice).toMatchObject({ available: false, speechReady: false })
  })

  it('returns a generic 500 when the settings cannot be read', async () => {
    getVoiceAvatarInfo.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).get('/api/voice')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to load the voice settings.' })
  })
})

describe('POST /api/voice/transcriptions', () => {
  it('transcribes the recording with its format', async () => {
    transcribeSpeech.mockResolvedValue('is checkout down?')

    const res = await request(app)
      .post('/api/voice/transcriptions')
      .set('Content-Type', 'audio/webm;codecs=opus')
      .send(Buffer.from('opus-bytes'))

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ text: 'is checkout down?' })
    expect(transcribeSpeech).toHaveBeenCalledTimes(1)
    expect(transcribeSpeech).toHaveBeenCalledWith({
      audio: Buffer.from('opus-bytes'),
      mimeType: 'audio/webm',
      extension: 'webm',
      userId: 7,
    })
    expect(prepareSpeech).toHaveBeenCalledTimes(1)
    expect(prepareSpeech).toHaveBeenCalledWith()
  })

  it('still transcribes when the voice for the answer cannot be prepared ahead of time', async () => {
    transcribeSpeech.mockResolvedValue('hola')
    prepareSpeech.mockRejectedValue(new Error('connection refused'))

    const res = await request(app)
      .post('/api/voice/transcriptions')
      .set('Content-Type', 'audio/webm')
      .send(Buffer.from('opus-bytes'))

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ text: 'hola' })
    expect(console.error).toHaveBeenCalledWith('Failed to prepare the voice:', expect.any(Error))
  })

  it('maps Safari recordings to mp4', async () => {
    transcribeSpeech.mockResolvedValue('hola')

    await request(app).post('/api/voice/transcriptions').set('Content-Type', 'audio/mp4').send(Buffer.from('aac'))

    expect(transcribeSpeech).toHaveBeenCalledWith(expect.objectContaining({ mimeType: 'audio/mp4', extension: 'mp4' }))
  })

  it('rejects a format it cannot transcribe', async () => {
    const res = await request(app)
      .post('/api/voice/transcriptions')
      .set('Content-Type', 'video/quicktime')
      .send(Buffer.from('mov'))

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'Unsupported audio format.' })
    expect(transcribeSpeech).not.toHaveBeenCalled()
  })

  it('rejects an empty recording', async () => {
    const res = await request(app).post('/api/voice/transcriptions').set('Content-Type', 'audio/webm').send('')

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'The recording is empty.' })
  })

  it('explains that an admin has to turn it on when it is not available', async () => {
    isVoiceAvailable.mockResolvedValue(false)

    const res = await request(app).post('/api/voice/transcriptions').set('Content-Type', 'audio/webm').send('x')

    expect(res.status).toBe(422)
    expect(res.body.error).toContain('/admin → Voice')
    expect(transcribeSpeech).not.toHaveBeenCalled()
  })

  it('returns a generic 500 when the transcription fails', async () => {
    transcribeSpeech.mockRejectedValue(new Error('OpenAI could not transcribe the audio (HTTP 500): boom'))

    const res = await request(app).post('/api/voice/transcriptions').set('Content-Type', 'audio/webm').send('x')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to transcribe the recording.' })
  })
})

describe('POST /api/voice/speech', () => {
  it('streams the spoken answer back as raw audio while it is generated', async () => {
    synthesizeSpeech.mockImplementation(async (_text, { onAudio }) => {
      onAudio(Buffer.from('pcm-one|'))
      onAudio(Buffer.from('pcm-two'))
    })

    const res = await request(app)
      .post('/api/voice/speech')
      .send({ text: '  Checkout is fine.  ' })
      .buffer(true)
      .parse(collectBinary)

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('audio/pcm;rate=24000')
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.headers['x-accel-buffering']).toBe('no')
    expect(res.body.toString()).toBe('pcm-one|pcm-two')
    expect(synthesizeSpeech).toHaveBeenCalledTimes(1)
    expect(synthesizeSpeech).toHaveBeenCalledWith('Checkout is fine.', {
      signal: expect.any(AbortSignal),
      onAudio: expect.any(Function),
      userId: 7,
    })
  })

  it('answers with empty audio when there was nothing to say', async () => {
    synthesizeSpeech.mockResolvedValue(undefined)

    const res = await request(app).post('/api/voice/speech').send({ text: 'Hi' }).buffer(true).parse(collectBinary)

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('audio/pcm;rate=24000')
    expect(res.body).toHaveLength(0)
  })

  it('cuts the stream when the speech fails halfway, so the browser does not play a truncated answer as complete', async () => {
    synthesizeSpeech.mockImplementation(async (_text, { onAudio }) => {
      onAudio(Buffer.from('partial'))
      throw new Error('OpenAI could not read the answer aloud: the connection closed (1006).')
    })

    await expect(request(app).post('/api/voice/speech').send({ text: 'Hi' })).rejects.toThrow()

    expect(console.error).toHaveBeenCalledWith('Failed to synthesize the speech:', expect.any(Error))
  })

  it('requires some text', async () => {
    const res = await request(app).post('/api/voice/speech').send({ text: '   ' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'A "text" string is required.' })
  })

  it('rejects text longer than one spoken chunk', async () => {
    const res = await request(app)
      .post('/api/voice/speech')
      .send({ text: 'a'.repeat(1001) })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'The text is too long (max 1000 characters).' })
    expect(synthesizeSpeech).not.toHaveBeenCalled()
  })

  it('explains that an admin has to turn it on when it is not available', async () => {
    isVoiceAvailable.mockResolvedValue(false)

    const res = await request(app).post('/api/voice/speech').send({ text: 'Hi' })

    expect(res.status).toBe(422)
    expect(synthesizeSpeech).not.toHaveBeenCalled()
  })

  it('tells the person what is wrong when the voice provider refuses to speak', async () => {
    const refusal = new Error('Cartesia has run out of credits: add more to the Cartesia account.')
    refusal.userMessage = 'Voice mode cannot speak right now: the voice provider has run out of credits.'
    synthesizeSpeech.mockRejectedValue(refusal)

    const res = await request(app).post('/api/voice/speech').send({ text: 'Hi' })

    expect(res.status).toBe(502)
    expect(res.body).toEqual({ error: 'Voice mode cannot speak right now: the voice provider has run out of credits.' })
  })

  it('returns a generic 500 when the speech cannot be synthesized', async () => {
    synthesizeSpeech.mockRejectedValue(new Error('OpenAI could not read the answer aloud: rate limit reached.'))

    const res = await request(app).post('/api/voice/speech').send({ text: 'Hi' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to synthesize the speech.' })
  })

  it('stays quiet when the client went away and the request was aborted', async () => {
    const abort = new Error('aborted')
    abort.name = 'AbortError'
    synthesizeSpeech.mockRejectedValue(abort)

    const pending = request(app).post('/api/voice/speech').send({ text: 'Hi' }).timeout(200)

    await expect(pending).rejects.toThrow()
    expect(console.error).not.toHaveBeenCalled()
  })
})

describe('GET /api/voice/avatar', () => {
  it('serves the uploaded glb tagged with its hash', async () => {
    getVoiceAvatar.mockResolvedValue({ data: Buffer.from('glTF-bytes'), sha256: 'abc123' })

    const res = await request(app).get('/api/voice/avatar').buffer(true).parse(collectBinary)

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBe('model/gltf-binary')
    expect(res.headers.etag).toBe('"abc123"')
    expect(res.body.toString()).toBe('glTF-bytes')
  })

  it('returns 404 when no avatar was uploaded', async () => {
    getVoiceAvatar.mockResolvedValue(null)

    const res = await request(app).get('/api/voice/avatar')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'No avatar has been uploaded.' })
  })

  it('returns a generic 500 when the avatar cannot be read', async () => {
    getVoiceAvatar.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).get('/api/voice/avatar')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to load the avatar.' })
  })
})

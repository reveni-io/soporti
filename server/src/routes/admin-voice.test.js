import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const isVoiceEnabled = vi.fn()
const getVoice = vi.fn()
const setVoice = vi.fn()
const setVoiceEnabled = vi.fn()
const getSpeechProviderId = vi.fn()
const setSpeechProviderId = vi.fn()
const isCartesiaConfigured = vi.fn()
const setCartesiaApiKey = vi.fn()
const getCartesiaVoice = vi.fn()
vi.mock('../voice/settings.js', async () => {
  const actual = await vi.importActual('../voice/settings.js')
  return {
    parseVoice: actual.parseVoice,
    parseVoiceEnabled: actual.parseVoiceEnabled,
    parseCartesiaApiKey: actual.parseCartesiaApiKey,
    isVoiceEnabled,
    getVoice,
    setVoice,
    setVoiceEnabled,
    getSpeechProviderId,
    setSpeechProviderId,
    isCartesiaConfigured,
    setCartesiaApiKey,
    getCartesiaVoice,
  }
})

const getVoiceReadiness = vi.fn()
vi.mock('../voice/client.js', () => ({ getVoiceReadiness }))

const getVoiceAvatarInfo = vi.fn()
const saveVoiceAvatar = vi.fn()
const deleteVoiceAvatar = vi.fn()
vi.mock('../db/voice-avatars.js', () => ({ getVoiceAvatarInfo, saveVoiceAvatar, deleteVoiceAvatar }))

const { default: adminVoiceRouter } = await import('./admin-voice.js')

const app = express()
app.use(express.json())
app.use('/api/admin/config/voice', adminVoiceRouter)

const CARTESIA_KEY = 'sk_car_TestKey1234567890abcd'
const UPDATED_AT = new Date('2026-12-08T17:00:00Z')
const GLB = Buffer.concat([Buffer.from('glTF'), Buffer.alloc(16)])

beforeEach(() => {
  vi.clearAllMocks()
  isVoiceEnabled.mockResolvedValue(true)
  getVoiceReadiness.mockResolvedValue({ listeningConfigured: true, speechConfigured: true, speechSupported: true })
  getVoice.mockResolvedValue('ash')
  getSpeechProviderId.mockResolvedValue(null)
  isCartesiaConfigured.mockResolvedValue(false)
  getCartesiaVoice.mockResolvedValue(null)
  getVoiceAvatarInfo.mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('GET /api/admin/config/voice', () => {
  it('reports the voice, the choices and the uploaded avatar', async () => {
    getVoiceAvatarInfo.mockResolvedValue({ sha256: 'abc', bytes: 2048, updatedAt: UPDATED_AT })

    const res = await request(app).get('/api/admin/config/voice')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      enabled: true,
      configured: true,
      listeningConfigured: true,
      speechConfigured: true,
      supported: true,
      provider: 'openai',
      providers: [
        { id: 'openai', label: 'OpenAI' },
        { id: 'cartesia', label: 'Cartesia' },
      ],
      voice: 'ash',
      voices: expect.arrayContaining(['ash', 'cedar', 'coral']),
      cartesia: { keyConfigured: false, voice: null },
      avatar: { bytes: 2048, updatedAt: UPDATED_AT.toISOString() },
      maxAvatarMb: 20,
    })
  })

  it('reports the chosen Cartesia setup without ever returning its key', async () => {
    getSpeechProviderId.mockResolvedValue('cartesia')
    isCartesiaConfigured.mockResolvedValue(true)
    getCartesiaVoice.mockResolvedValue({ id: 'voice-clara', name: 'Clara', language: 'en' })

    const res = await request(app).get('/api/admin/config/voice')

    expect(res.status).toBe(200)
    expect(res.body.provider).toBe('cartesia')
    expect(res.body.cartesia).toEqual({
      keyConfigured: true,
      voice: { id: 'voice-clara', name: 'Clara', language: 'en' },
    })
    expect(JSON.stringify(res.body)).not.toContain(CARTESIA_KEY)
  })

  it('says which of listening and speaking is missing', async () => {
    getVoiceReadiness.mockResolvedValue({ listeningConfigured: true, speechConfigured: false, speechSupported: true })

    const res = await request(app).get('/api/admin/config/voice')

    expect(res.body).toMatchObject({ configured: false, listeningConfigured: true, speechConfigured: false })
  })

  it('reports OpenAI for a stored provider it no longer knows', async () => {
    getSpeechProviderId.mockResolvedValue('retired')

    const res = await request(app).get('/api/admin/config/voice')

    expect(res.body.provider).toBe('openai')
  })

  it('reports when the server cannot read answers aloud', async () => {
    getVoiceReadiness.mockResolvedValue({ listeningConfigured: true, speechConfigured: true, speechSupported: false })

    const res = await request(app).get('/api/admin/config/voice')

    expect(res.status).toBe(200)
    expect(res.body.configured).toBe(true)
    expect(res.body.supported).toBe(false)
  })

  it('reports it unconfigured without the OpenAI key it needs to listen', async () => {
    getVoiceReadiness.mockResolvedValue({ listeningConfigured: false, speechConfigured: true, speechSupported: true })

    const res = await request(app).get('/api/admin/config/voice')

    expect(res.status).toBe(200)
    expect(res.body.configured).toBe(false)
  })

  it('reports no avatar while none is uploaded', async () => {
    const res = await request(app).get('/api/admin/config/voice')

    expect(res.body.avatar).toBeNull()
  })

  it('returns a generic 500 when the settings cannot be read', async () => {
    getVoice.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).get('/api/admin/config/voice')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to load the voice settings.' })
  })
})

describe('PUT /api/admin/config/voice/provider', () => {
  it('switches the voice provider', async () => {
    const res = await request(app).put('/api/admin/config/voice/provider').send({ provider: 'cartesia' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ provider: 'cartesia' })
    expect(setSpeechProviderId).toHaveBeenCalledTimes(1)
    expect(setSpeechProviderId).toHaveBeenCalledWith('cartesia')
  })

  it('rejects a provider it does not know', async () => {
    const res = await request(app).put('/api/admin/config/voice/provider').send({ provider: 'other' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'That is not a supported voice provider.' })
    expect(setSpeechProviderId).not.toHaveBeenCalled()
  })

  it('returns a generic 500 when the provider cannot be saved', async () => {
    setSpeechProviderId.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).put('/api/admin/config/voice/provider').send({ provider: 'openai' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the voice provider.' })
  })
})

describe('PUT /api/admin/config/voice/cartesia/key', () => {
  it('saves the trimmed key and only says that one is configured', async () => {
    const res = await request(app)
      .put('/api/admin/config/voice/cartesia/key')
      .send({ key: `  ${CARTESIA_KEY}  ` })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ keyConfigured: true })
    expect(setCartesiaApiKey).toHaveBeenCalledTimes(1)
    expect(setCartesiaApiKey).toHaveBeenCalledWith(CARTESIA_KEY)
  })

  it('removes the key when it is sent empty', async () => {
    const res = await request(app).put('/api/admin/config/voice/cartesia/key').send({ key: '' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ keyConfigured: false })
    expect(setCartesiaApiKey).toHaveBeenCalledTimes(1)
    expect(setCartesiaApiKey).toHaveBeenCalledWith('')
  })

  it('rejects a key that is not a string', async () => {
    const res = await request(app).put('/api/admin/config/voice/cartesia/key').send({ key: 42 })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: '"key" must be a string.' })
    expect(setCartesiaApiKey).not.toHaveBeenCalled()
  })

  it('returns a generic 500 that does not repeat the key when it cannot be saved', async () => {
    setCartesiaApiKey.mockRejectedValue(new Error(`could not store ${CARTESIA_KEY}`))

    const res = await request(app).put('/api/admin/config/voice/cartesia/key').send({ key: CARTESIA_KEY })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the Cartesia API key.' })
  })
})

describe('PUT /api/admin/config/voice/enabled', () => {
  it('turns voice mode on or off', async () => {
    const res = await request(app).put('/api/admin/config/voice/enabled').send({ enabled: false })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ enabled: false })
    expect(setVoiceEnabled).toHaveBeenCalledTimes(1)
    expect(setVoiceEnabled).toHaveBeenCalledWith(false)
  })

  it('rejects a value that is not a boolean', async () => {
    const res = await request(app).put('/api/admin/config/voice/enabled').send({ enabled: 'on' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: '"enabled" must be a boolean.' })
    expect(setVoiceEnabled).not.toHaveBeenCalled()
  })

  it('returns a generic 500 when the switch cannot be saved', async () => {
    setVoiceEnabled.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).put('/api/admin/config/voice/enabled').send({ enabled: true })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save whether voice mode is on.' })
  })
})

describe('PUT /api/admin/config/voice/voice', () => {
  it('saves a supported voice', async () => {
    const res = await request(app).put('/api/admin/config/voice/voice').send({ voice: 'cedar' })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ voice: 'cedar' })
    expect(setVoice).toHaveBeenCalledTimes(1)
    expect(setVoice).toHaveBeenCalledWith('cedar')
  })

  it('rejects an unknown voice', async () => {
    const res = await request(app).put('/api/admin/config/voice/voice').send({ voice: 'darth' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'That is not a supported voice.' })
    expect(setVoice).not.toHaveBeenCalled()
  })

  it('returns a generic 500 when the voice cannot be saved', async () => {
    setVoice.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).put('/api/admin/config/voice/voice').send({ voice: 'cedar' })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the voice.' })
  })
})

describe('PUT /api/admin/config/voice/avatar', () => {
  it('stores a binary glTF file', async () => {
    saveVoiceAvatar.mockResolvedValue({ sha256: 'abc', bytes: GLB.length, updatedAt: UPDATED_AT })

    const res = await request(app)
      .put('/api/admin/config/voice/avatar')
      .set('Content-Type', 'model/gltf-binary')
      .send(GLB)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ avatar: { bytes: GLB.length, updatedAt: UPDATED_AT.toISOString() } })
    expect(saveVoiceAvatar).toHaveBeenCalledTimes(1)
    expect(saveVoiceAvatar).toHaveBeenCalledWith(GLB)
  })

  it('rejects a file that is not a binary glTF', async () => {
    const res = await request(app)
      .put('/api/admin/config/voice/avatar')
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('this is a png, honest'))

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'The avatar must be a binary glTF (.glb) file.' })
    expect(saveVoiceAvatar).not.toHaveBeenCalled()
  })

  it('rejects a request that carries no file', async () => {
    const res = await request(app)
      .put('/api/admin/config/voice/avatar')
      .send({ avatar: ['glTF'] })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'The avatar must be a binary glTF (.glb) file.' })
    expect(saveVoiceAvatar).not.toHaveBeenCalled()
  })

  it('rejects a file too short to be a binary glTF', async () => {
    const res = await request(app)
      .put('/api/admin/config/voice/avatar')
      .set('Content-Type', 'model/gltf-binary')
      .send(Buffer.from('glTF'))

    expect(res.status).toBe(400)
    expect(saveVoiceAvatar).not.toHaveBeenCalled()
  })

  it('returns a generic 500 when the avatar cannot be stored', async () => {
    saveVoiceAvatar.mockRejectedValue(new Error('connection refused'))

    const res = await request(app)
      .put('/api/admin/config/voice/avatar')
      .set('Content-Type', 'model/gltf-binary')
      .send(GLB)

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to save the avatar.' })
  })
})

describe('DELETE /api/admin/config/voice/avatar', () => {
  it('removes the avatar', async () => {
    deleteVoiceAvatar.mockResolvedValue(true)

    const res = await request(app).delete('/api/admin/config/voice/avatar')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ avatar: null })
    expect(deleteVoiceAvatar).toHaveBeenCalledTimes(1)
  })

  it('returns a generic 500 when the avatar cannot be removed', async () => {
    deleteVoiceAvatar.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).delete('/api/admin/config/voice/avatar')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to delete the avatar.' })
  })
})

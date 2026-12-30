import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const isVoiceEnabled = vi.fn()
const getVoice = vi.fn()
const setVoice = vi.fn()
const setVoiceEnabled = vi.fn()
vi.mock('../voice/settings.js', async () => {
  const actual = await vi.importActual('../voice/settings.js')
  return {
    parseVoice: actual.parseVoice,
    parseVoiceEnabled: actual.parseVoiceEnabled,
    isVoiceEnabled,
    getVoice,
    setVoice,
    setVoiceEnabled,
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

const UPDATED_AT = new Date('2026-12-08T17:00:00Z')
const GLB = Buffer.concat([Buffer.from('glTF'), Buffer.alloc(16)])

beforeEach(() => {
  vi.clearAllMocks()
  isVoiceEnabled.mockResolvedValue(true)
  getVoiceReadiness.mockResolvedValue({ listeningConfigured: true, speechConfigured: true, speechSupported: true })
  getVoice.mockResolvedValue('ash')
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
      supported: true,
      voice: 'ash',
      voices: expect.arrayContaining(['ash', 'cedar', 'coral']),
      avatar: { bytes: 2048, updatedAt: UPDATED_AT.toISOString() },
      maxAvatarMb: 20,
    })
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

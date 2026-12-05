import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import { wrappedEditionFixture } from '../__fixtures__/wrapped-edition.js'

const getConfigValue = vi.fn()
const setConfigValue = vi.fn()
vi.mock('../db/app-config.js', () => ({ getConfigValue, setConfigValue }))

const { _resetWrappedSettingsCacheForTests } = await import('../wrapped/settings.js')
const { default: adminWrappedRouter } = await import('./admin-wrapped.js')

const app = express()
app.use(express.json())
app.use('/api/admin/config/wrapped', adminWrappedRouter)

beforeEach(() => {
  getConfigValue.mockReset()
  setConfigValue.mockReset()
  _resetWrappedSettingsCacheForTests()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('admin wrapped settings', () => {
  it('returns the stored edition and its end date', async () => {
    getConfigValue.mockImplementation(async key => (key === 'wrapped_edition' ? wrappedEditionFixture : '2031-08-31'))

    const res = await request(app).get('/api/admin/config/wrapped')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ edition: wrappedEditionFixture, visibleUntil: '2031-08-31' })
  })

  it('returns no edition and no end date when nothing was stored', async () => {
    getConfigValue.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/config/wrapped')

    expect(res.body).toEqual({ edition: null, visibleUntil: '' })
  })

  it('saves a pasted edition after checking its format', async () => {
    const res = await request(app)
      .put('/api/admin/config/wrapped/edition')
      .send({ edition: JSON.stringify(wrappedEditionFixture) })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ edition: wrappedEditionFixture })
    expect(setConfigValue).toHaveBeenCalledTimes(1)
    expect(setConfigValue).toHaveBeenCalledWith('wrapped_edition', wrappedEditionFixture)
  })

  it('refuses an edition that does not match the format and stores nothing', async () => {
    const res = await request(app)
      .put('/api/admin/config/wrapped/edition')
      .send({ edition: JSON.stringify({ year: 2031 }) })

    expect(res.status).toBe(400)
    expect(res.body.error).toMatch(/^The edition does not match the format\./)
    expect(setConfigValue).not.toHaveBeenCalled()
  })

  it('clears the edition with an empty text', async () => {
    const res = await request(app).put('/api/admin/config/wrapped/edition').send({ edition: '' })

    expect(res.body).toEqual({ edition: null })
    expect(setConfigValue).toHaveBeenCalledWith('wrapped_edition', '')
  })

  it('saves and clears the end date', async () => {
    const saved = await request(app).put('/api/admin/config/wrapped/visible-until').send({ visibleUntil: '2031-08-31' })
    const cleared = await request(app).put('/api/admin/config/wrapped/visible-until').send({ visibleUntil: '' })

    expect(saved.body).toEqual({ visibleUntil: '2031-08-31' })
    expect(cleared.body).toEqual({ visibleUntil: '' })
    expect(setConfigValue).toHaveBeenNthCalledWith(1, 'wrapped_visible_until', '2031-08-31')
    expect(setConfigValue).toHaveBeenNthCalledWith(2, 'wrapped_visible_until', '')
  })

  it('refuses an end date that is not a day', async () => {
    const res = await request(app).put('/api/admin/config/wrapped/visible-until').send({ visibleUntil: 'soon' })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'The date must look like 2027-01-15.' })
    expect(setConfigValue).not.toHaveBeenCalled()
  })

  it('answers 500 with a generic message when saving fails', async () => {
    setConfigValue.mockRejectedValue(new Error('connection refused'))

    const edition = await request(app).put('/api/admin/config/wrapped/edition').send({ edition: '' })
    const day = await request(app).put('/api/admin/config/wrapped/visible-until').send({ visibleUntil: '' })

    expect(edition.status).toBe(500)
    expect(edition.body).toEqual({ error: 'Failed to save the Wrapped edition.' })
    expect(day.status).toBe(500)
    expect(day.body).toEqual({ error: 'Failed to save the Wrapped end date.' })
  })

  it('answers 500 with a generic message when reading fails', async () => {
    getConfigValue.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).get('/api/admin/config/wrapped')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to read the Wrapped settings.' })
  })
})

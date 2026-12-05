import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const getWrappedYear = vi.fn()
vi.mock('../db/wrapped.js', () => ({ getWrappedYear }))

const getAvailableWrappedEdition = vi.fn()
vi.mock('../wrapped/settings.js', () => ({ getAvailableWrappedEdition }))

const { default: wrappedRouter } = await import('./wrapped.js')

const EDITION = {
  year: 2031,
  from: '2031-03-03',
  to: '2031-06-27',
  timeZone: 'Europe/Lisbon',
  totals: { runs: 4210 },
}

const YOU = {
  runs: 42,
  activeDays: 12,
  people: 18,
  topPercent: 30,
  topChannel: { channel: 'web', runs: 30 },
  databaseQueries: 18,
  codeSearches: 7,
  persona: 'data',
}

const app = express()
app.use((req, _res, next) => {
  req.user = { id: 7 }
  next()
})
app.use('/api/wrapped', wrappedRouter)

beforeEach(() => {
  getWrappedYear.mockReset()
  getAvailableWrappedEdition.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('GET /api/wrapped', () => {
  it('returns the edition together with the year of the signed-in user inside its period', async () => {
    getAvailableWrappedEdition.mockResolvedValue(EDITION)
    getWrappedYear.mockResolvedValue(YOU)

    const res = await request(app).get('/api/wrapped')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ wrapped: { ...EDITION, you: YOU } })
    expect(getWrappedYear).toHaveBeenCalledTimes(1)
    expect(getWrappedYear).toHaveBeenCalledWith(7, { from: '2031-03-03', to: '2031-06-27', timeZone: 'Europe/Lisbon' })
  })

  it('answers 404 when there is no edition to watch', async () => {
    getAvailableWrappedEdition.mockResolvedValue(null)

    const res = await request(app).get('/api/wrapped')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'There is no Wrapped to watch right now.' })
    expect(getWrappedYear).not.toHaveBeenCalled()
  })

  it('answers 500 with a generic message when the query fails', async () => {
    getAvailableWrappedEdition.mockResolvedValue(EDITION)
    getWrappedYear.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).get('/api/wrapped')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Could not load your Wrapped.' })
  })
})

describe('GET /api/wrapped/availability', () => {
  it('says which edition can be watched', async () => {
    getAvailableWrappedEdition.mockResolvedValue(EDITION)

    const res = await request(app).get('/api/wrapped/availability')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ available: true, year: 2031 })
  })

  it('says there is none when nothing is available', async () => {
    getAvailableWrappedEdition.mockResolvedValue(null)

    const res = await request(app).get('/api/wrapped/availability')

    expect(res.body).toEqual({ available: false })
  })

  it('answers 500 with a generic message when the check fails', async () => {
    getAvailableWrappedEdition.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).get('/api/wrapped/availability')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Could not check the Wrapped.' })
  })
})

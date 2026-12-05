import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const getSetupStatus = vi.fn()

vi.mock('../integrations/setup-status.js', () => ({ getSetupStatus }))

const { default: adminSetupStatusRouter } = await import('./admin-setup-status.js')

const app = express()
app.use('/api/admin/setup-status', adminSetupStatusRouter)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('GET /api/admin/setup-status', () => {
  it('returns which sections are configured', async () => {
    getSetupStatus.mockResolvedValue({ llm: true, sentry: false })

    const res = await request(app).get('/api/admin/setup-status')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ status: { llm: true, sentry: false } })
    expect(getSetupStatus).toHaveBeenCalledTimes(1)
  })

  it('returns a generic 500 when the status cannot be read', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    getSetupStatus.mockRejectedValue(new Error('db down'))

    const res = await request(app).get('/api/admin/setup-status')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to load the setup status.' })
    expect(consoleError).toHaveBeenCalledWith('Failed to load the setup status:', expect.any(Error))
    consoleError.mockRestore()
  })
})

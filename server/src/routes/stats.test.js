import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const getUsageStats = vi.fn()

vi.mock('../db/stats.js', () => ({ getUsageStats, USAGE_WINDOW_DAYS: 7 }))

const { default: statsRouter, _resetStatsCacheForTests } = await import('./stats.js')

const app = express()
app.use('/api/stats', statsRouter)

beforeEach(() => {
  getUsageStats.mockReset()
  _resetStatsCacheForTests()
})

describe('GET /api/stats', () => {
  it('returns the usage stats of the window', async () => {
    getUsageStats.mockResolvedValue({ conversations: 128, activeUsers: 9 })

    const res = await request(app).get('/api/stats')

    expect(res.status).toBe(200)
    expect(res.body.stats).toEqual({ windowDays: 7, conversations: 128, activeUsers: 9 })
  })

  it('caches the response between requests', async () => {
    getUsageStats.mockResolvedValue({ conversations: 1, activeUsers: 1 })

    await request(app).get('/api/stats')
    const res = await request(app).get('/api/stats')

    expect(res.body.stats.conversations).toBe(1)
    expect(getUsageStats).toHaveBeenCalledTimes(1)
  })

  it('nulls the stats and skips the cache when the usage query fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    getUsageStats.mockRejectedValue(new Error('db down'))

    const first = await request(app).get('/api/stats')
    expect(first.body.stats).toEqual({ windowDays: 7, conversations: null, activeUsers: null })

    getUsageStats.mockResolvedValue({ conversations: 3, activeUsers: 1 })
    const second = await request(app).get('/api/stats')

    expect(second.body.stats.conversations).toBe(3)
    expect(getUsageStats).toHaveBeenCalledTimes(2)
  })
})

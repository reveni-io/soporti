import { describe, expect, it } from 'vitest'
import express from 'express'
import request from 'supertest'
import { beginShutdown } from './active-runs.js'
import { rejectNewWork } from './reject-new-work.js'

function buildApp() {
  const app = express()
  app.post('/work', rejectNewWork, (_req, res) => res.json({ ok: true }))

  return app
}

describe('rejectNewWork', () => {
  it('lets a request through until the shutdown begins, then answers 503 and closes the connection', async () => {
    const app = buildApp()

    const before = await request(app).post('/work')
    expect(before.status).toBe(200)

    beginShutdown()

    const after = await request(app).post('/work')
    expect(after.status).toBe(503)
    expect(after.headers.connection).toBe('close')
    expect(after.headers['retry-after']).toBe('5')
    expect(after.body.error).toMatch(/restarting/)
  })
})

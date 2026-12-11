import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'

const findUserById = vi.fn()
vi.mock('../db/users.js', () => ({ findUserById }))

const recordImpersonation = vi.fn()
vi.mock('../db/impersonations.js', () => ({ recordImpersonation }))

const { default: adminImpersonationsRouter } = await import('./admin-impersonations.js')

const ADMIN = { id: 7, email: 'ada@example.com', name: 'Ada', role: 'admin' }
const USER = { id: 12, email: 'grace@example.com', name: 'Grace', picture: 'https://example.com/g.png', role: 'user' }

function buildApp({ apiKey = null } = {}) {
  const app = express()
  app.use(express.json())
  app.use((req, _res, next) => {
    req.user = ADMIN
    if (apiKey) req.apiKey = apiKey
    next()
  })
  app.use('/api/admin/impersonations', adminImpersonationsRouter)
  return app
}

beforeEach(() => {
  findUserById.mockReset()
  recordImpersonation.mockReset()
  recordImpersonation.mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('admin impersonations', () => {
  it('returns a session of the user that names the admin, and records who opened it', async () => {
    findUserById.mockResolvedValue(USER)

    const res = await request(buildApp()).post('/api/admin/impersonations').send({ userId: 12 })

    expect(res.status).toBe(201)
    expect(res.body.user).toEqual({
      email: 'grace@example.com',
      name: 'Grace',
      picture: 'https://example.com/g.png',
      role: 'user',
    })
    expect(jwt.verify(res.body.token, process.env.JWT_SECRET)).toMatchObject({
      id: 12,
      email: 'grace@example.com',
      act: { id: 7, email: 'ada@example.com' },
    })
    expect(findUserById).toHaveBeenCalledWith(12)
    expect(recordImpersonation).toHaveBeenCalledTimes(1)
    expect(recordImpersonation).toHaveBeenCalledWith({ adminId: 7, userId: 12 })
  })

  it.each([['12'], [0], [-3], [1.5], [null]])('refuses %j as the user ID', async userId => {
    const res = await request(buildApp()).post('/api/admin/impersonations').send({ userId })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('"userId" must be the ID of a user.')
    expect(findUserById).not.toHaveBeenCalled()
  })

  it('returns 404 for a user that does not exist', async () => {
    findUserById.mockResolvedValue(null)

    const res = await request(buildApp()).post('/api/admin/impersonations').send({ userId: 99 })

    expect(res.status).toBe(404)
    expect(recordImpersonation).not.toHaveBeenCalled()
  })

  it('refuses to impersonate an admin', async () => {
    findUserById.mockResolvedValue({ ...USER, role: 'admin' })

    const res = await request(buildApp()).post('/api/admin/impersonations').send({ userId: 12 })

    expect(res.status).toBe(403)
    expect(res.body).toEqual({ error: 'Admins cannot be impersonated.' })
    expect(res.body.token).toBeUndefined()
    expect(recordImpersonation).not.toHaveBeenCalled()
  })

  it('refuses an API key', async () => {
    const res = await request(buildApp({ apiKey: { id: 3, sources: [] } }))
      .post('/api/admin/impersonations')
      .send({ userId: 12 })

    expect(res.status).toBe(403)
    expect(findUserById).not.toHaveBeenCalled()
  })

  it('returns a generic 500 and no session when the record cannot be stored', async () => {
    findUserById.mockResolvedValue(USER)
    recordImpersonation.mockRejectedValue(new Error('db down'))

    const res = await request(buildApp()).post('/api/admin/impersonations').send({ userId: 12 })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to impersonate the user.' })
  })
})

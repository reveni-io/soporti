import { describe, it, expect, vi, beforeEach } from 'vitest'

const values = vi.fn()
const insert = vi.fn(() => ({ values }))
vi.mock('./index.js', () => ({ getDb: () => ({ insert }) }))

const { impersonations } = await import('./schema.js')
const { recordImpersonation } = await import('./impersonations.js')

beforeEach(() => {
  values.mockReset()
  values.mockResolvedValue(undefined)
  insert.mockClear()
})

describe('recordImpersonation', () => {
  it('stores which admin opened which user', async () => {
    await recordImpersonation({ adminId: 7, userId: 1 })

    expect(insert).toHaveBeenCalledTimes(1)
    expect(insert).toHaveBeenCalledWith(impersonations)
    expect(values).toHaveBeenCalledWith({ adminId: 7, userId: 1 })
  })
})

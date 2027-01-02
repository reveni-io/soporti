import { describe, it, expect, vi } from 'vitest'
import { nullWhenMissing } from './missing.js'

function failure(status) {
  return Object.assign(new Error('Request failed'), { status })
}

describe('nullWhenMissing', () => {
  it('gives what the load returns', async () => {
    await expect(nullWhenMissing(async () => ({ id: 1 }))).resolves.toEqual({ id: 1 })
  })

  it('gives nothing when the thing asked for is invalid or does not exist', async () => {
    await expect(nullWhenMissing(vi.fn().mockRejectedValue(failure(404)))).resolves.toBeNull()
    await expect(nullWhenMissing(vi.fn().mockRejectedValue(failure(400)))).resolves.toBeNull()
  })

  it('lets any other failure through', async () => {
    await expect(nullWhenMissing(vi.fn().mockRejectedValue(failure(500)))).rejects.toThrow('Request failed')
  })
})

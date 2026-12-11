import { describe, it, expect } from 'vitest'
import { currentImpersonator, isImpersonating, runAsImpersonation } from './impersonation.js'

const ADMIN = { id: 7, email: 'ada@example.com' }

describe('impersonation context', () => {
  it('is empty outside an impersonated request', () => {
    expect(currentImpersonator()).toBeNull()
    expect(isImpersonating()).toBe(false)
  })

  it('exposes the admin to everything the request runs, including later async work', async () => {
    const seen = await runAsImpersonation(ADMIN, async () => {
      await new Promise(resolve => setTimeout(resolve, 1))
      return { impersonator: currentImpersonator(), impersonating: isImpersonating() }
    })

    expect(seen).toEqual({ impersonator: ADMIN, impersonating: true })
    expect(isImpersonating()).toBe(false)
  })
})

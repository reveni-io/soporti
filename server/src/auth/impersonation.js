import { AsyncLocalStorage } from 'node:async_hooks'

const impersonation = new AsyncLocalStorage()

export function runAsImpersonation(impersonator, callback) {
  return impersonation.run(impersonator, callback)
}

export function currentImpersonator() {
  return impersonation.getStore() ?? null
}

export function isImpersonating() {
  return currentImpersonator() !== null
}

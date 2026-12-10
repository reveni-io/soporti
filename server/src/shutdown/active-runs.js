const activeRuns = new Set()
const idleListeners = new Set()

let isShuttingDown = false

export function beginShutdown() {
  isShuttingDown = true
}

export function isShutdownBegun() {
  return isShuttingDown
}

function notifyIdle() {
  for (const listener of [...idleListeners]) listener()
}

export async function trackActiveRun(task) {
  const run = {}
  activeRuns.add(run)

  try {
    return await task()
  } finally {
    activeRuns.delete(run)
    if (activeRuns.size === 0) notifyIdle()
  }
}

export function countActiveRuns() {
  return activeRuns.size
}

export function waitForActiveRuns(timeoutMs) {
  if (activeRuns.size === 0) return Promise.resolve(true)

  return new Promise(resolve => {
    const timer = setTimeout(() => finish(false), timeoutMs)

    function finish(isIdle) {
      clearTimeout(timer)
      idleListeners.delete(onIdle)
      resolve(isIdle)
    }

    function onIdle() {
      finish(true)
    }

    idleListeners.add(onIdle)
  })
}

export async function drainActiveRuns(graceMs) {
  const pending = activeRuns.size
  if (pending === 0) return true

  console.log(`[shutdown] Waiting up to ${Math.round(graceMs / 1000)}s for ${pending} run(s) in flight.`)

  const isIdle = await waitForActiveRuns(graceMs)
  if (isIdle) {
    console.log('[shutdown] Every run in flight finished.')
    return true
  }

  console.error(`[shutdown] Exiting with ${activeRuns.size} run(s) still in flight.`)
  return false
}

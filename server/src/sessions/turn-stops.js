const STOPPED_REASON = 'The user stopped this chat while this waited its turn, so it was not done.'

const turns = new Map()

function turnKey(requestId, userId) {
  return `${userId}:${requestId}`
}

export function trackTurn(requestId, userId) {
  if (!requestId) return null

  const key = turnKey(requestId, userId)
  turns.set(key, new AbortController())

  return key
}

export function stopTurn(requestId, userId) {
  const turn = turns.get(turnKey(requestId, userId))
  if (!turn) return false

  turn.abort(new Error(STOPPED_REASON))

  return true
}

export function isTurnStopped(key) {
  return turns.get(key)?.signal.aborted === true
}

export function turnStopSignal(key) {
  return turns.get(key)?.signal ?? null
}

export function releaseTurn(key) {
  if (!key) return

  turns.delete(key)
}

export function _countTrackedTurnsForTests() {
  return turns.size
}

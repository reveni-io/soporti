export function createThrottledWriter(write, { intervalMs }) {
  const state = { lastWrite: 0, timer: null, writing: Promise.resolve(), closed: false }

  function run() {
    state.timer = null
    state.lastWrite = Date.now()

    return write()
  }

  function enqueue() {
    state.writing = state.writing.then(run)

    return state.writing
  }

  function schedule() {
    if (state.closed || state.timer) return

    const wait = Math.max(0, state.lastWrite + intervalMs - Date.now())

    state.timer = setTimeout(enqueue, wait)
  }

  function cancel() {
    state.closed = true
    clearTimeout(state.timer)
    state.timer = null
  }

  function close() {
    if (state.closed) return state.writing

    state.closed = true
    if (state.timer) {
      clearTimeout(state.timer)
      enqueue()
    }

    return state.writing
  }

  return { schedule, cancel, close }
}

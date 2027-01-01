import { saveVersionProgress } from '../db/video-versions.js'
import { createThrottledWriter } from '../progress/throttled-writer.js'

const WRITE_INTERVAL_MS = 1000
const MAX_EVENTS = 50
const MAX_TEXT_LENGTH = 300
const SECONDS_PER_MINUTE = 60

export function formatClock(seconds) {
  const whole = Math.max(0, Math.round(seconds))
  const minutes = Math.floor(whole / SECONDS_PER_MINUTE)

  return `${minutes}:${String(whole % SECONDS_PER_MINUTE).padStart(2, '0')}`
}

function clip(text) {
  const value = String(text ?? '').trim()
  return value.length > MAX_TEXT_LENGTH ? `${value.slice(0, MAX_TEXT_LENGTH - 1)}…` : value
}

export function createProgressReporter(version, { save = saveVersionProgress, onCancelRequested = () => {} } = {}) {
  const state = { pending: {}, events: Array.isArray(version.events) ? version.events : [] }

  async function write() {
    const fields = { ...state.pending, events: state.events }
    state.pending = {}

    try {
      const saved = await save(version.id, fields)

      if (saved?.cancelRequested) onCancelRequested()
    } catch (err) {
      console.error('[videos] Failed to save the progress of a video version:', version.id, err)
    }
  }

  const writer = createThrottledWriter(write, { intervalMs: WRITE_INTERVAL_MS })

  function update(fields) {
    Object.assign(state.pending, fields)
    writer.schedule()
  }

  function step(text) {
    update({ step: clip(text) })
  }

  function event(text) {
    state.events = [...state.events, { at: new Date().toISOString(), text: clip(text) }].slice(-MAX_EVENTS)
    writer.schedule()
  }

  return { update, step, event, close: writer.close }
}

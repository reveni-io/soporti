import { computeNextRun } from './next-run.js'

export function parsePaused(body) {
  const { paused } = body ?? {}
  if (typeof paused !== 'boolean') return { error: 'Paused must be true or false.' }

  return { value: paused }
}

export function resumedRunAt(schedule, paused) {
  return paused ? schedule.nextRunAt : computeNextRun(schedule)
}

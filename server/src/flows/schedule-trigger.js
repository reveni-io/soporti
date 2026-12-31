import { computeNextRun } from '../schedules/next-run.js'

const RUN_KEY_PREFIX = 'run:'

function toTiming({ repeats, day, at, timezone }) {
  const [hour, minute] = at.split(':').map(Number)

  return { frequency: repeats, hour, minute, weekday: day, monthDay: day, timezone }
}

export function buildScheduledTrigger(at, since) {
  return { at: at.toISOString(), since: since ? since.toISOString() : '' }
}

export async function findScheduledItems(_userId, start, since) {
  const due = computeNextRun(toTiming(start.values), since)

  if (due > new Date()) return { items: [], checkedUntil: since }

  const trigger = buildScheduledTrigger(due, since)

  return { items: [{ key: `${RUN_KEY_PREFIX}${trigger.at}`, trigger }], checkedUntil: null }
}

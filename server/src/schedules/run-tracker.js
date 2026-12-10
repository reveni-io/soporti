import { trackActiveRun } from '../shutdown/active-runs.js'

const runningScheduleIds = new Set()

export function isScheduleRunning(scheduleId) {
  return runningScheduleIds.has(scheduleId)
}

export async function trackScheduleRun(scheduleId, run) {
  runningScheduleIds.add(scheduleId)

  try {
    return await trackActiveRun(run)
  } finally {
    runningScheduleIds.delete(scheduleId)
  }
}

const runningScheduleIds = new Set()

export function isScheduleRunning(scheduleId) {
  return runningScheduleIds.has(scheduleId)
}

export async function trackScheduleRun(scheduleId, run) {
  runningScheduleIds.add(scheduleId)

  try {
    return await run()
  } finally {
    runningScheduleIds.delete(scheduleId)
  }
}

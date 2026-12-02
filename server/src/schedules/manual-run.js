import { SCHEDULE_ERROR_MAX_LENGTH, SCHEDULE_STATUS_ERROR, SCHEDULE_STATUS_OK } from '../constants.js'
import { markManualScheduleRun } from '../db/schedules.js'
import { runSchedule } from './runner.js'
import { trackScheduleRun } from './run-tracker.js'

async function runAndRecord(schedule, conversationStore) {
  try {
    await runSchedule(schedule, conversationStore)
    await markManualScheduleRun(schedule.id, { status: SCHEDULE_STATUS_OK })
  } catch (err) {
    console.error(`[schedules] Failed to run schedule ${schedule.id} on demand:`, err)
    await markManualScheduleRun(schedule.id, {
      status: SCHEDULE_STATUS_ERROR,
      error: err.message.slice(0, SCHEDULE_ERROR_MAX_LENGTH),
    }).catch(markErr => console.error('[schedules] Failed to store the run error:', markErr.message))
  }
}

export function startManualRun(schedule, conversationStore) {
  return trackScheduleRun(schedule.id, () => runAndRecord(schedule, conversationStore))
}

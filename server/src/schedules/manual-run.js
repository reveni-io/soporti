import { SCHEDULE_ERROR_MAX_LENGTH, SCHEDULE_STATUS_ERROR, SCHEDULE_STATUS_OK } from '../constants.js'
import { runBotRoutine } from '../bots/routine-runner.js'
import { markScheduleRun, markScheduleStarted } from '../db/schedules.js'
import { runSchedule } from './runner.js'
import { trackScheduleRun } from './run-tracker.js'

function runOnDemand(schedule, conversationStore) {
  if (schedule.botId) return runBotRoutine(schedule, conversationStore)

  return runSchedule(schedule, conversationStore)
}

async function runAndRecord(schedule, conversationStore) {
  try {
    await markScheduleStarted(schedule.id)
    await runOnDemand(schedule, conversationStore)
    await markScheduleRun(schedule.id, { status: SCHEDULE_STATUS_OK })
  } catch (err) {
    console.error(`[schedules] Failed to run schedule ${schedule.id} on demand:`, err)
    await markScheduleRun(schedule.id, {
      status: SCHEDULE_STATUS_ERROR,
      error: err.message.slice(0, SCHEDULE_ERROR_MAX_LENGTH),
    }).catch(markErr => console.error('[schedules] Failed to store the run error:', markErr.message))
  }
}

export function startManualRun(schedule, conversationStore) {
  return trackScheduleRun(schedule.id, () => runAndRecord(schedule, conversationStore))
}

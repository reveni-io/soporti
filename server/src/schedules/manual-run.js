import {
  LLM_CHANNEL_BOTS,
  ROUTINE_LAUNCH_NOT_CONFIGURED,
  ROUTINE_LAUNCH_NOT_FOUND,
  ROUTINE_LAUNCH_RUNNING,
  SCHEDULE_ERROR_MAX_LENGTH,
  SCHEDULE_STATUS_ERROR,
  SCHEDULE_STATUS_OK,
} from '../constants.js'
import { runBotRoutine } from '../bots/routine-runner.js'
import { getRunnableRoutine } from '../db/routines.js'
import { markScheduleRun, markScheduleStarted } from '../db/schedules.js'
import { isChannelConfigured } from '../llm/model.js'
import { runSchedule } from './runner.js'
import { isScheduleRunning, trackScheduleRun } from './run-tracker.js'

function runOnDemand(schedule, conversationStore, launchedBy) {
  if (schedule.botId) return runBotRoutine(schedule, conversationStore, { launchedBy, launchRoutine })

  return runSchedule(schedule, conversationStore)
}

async function runAndRecord(schedule, conversationStore, launchedBy) {
  try {
    await markScheduleStarted(schedule.id)
    await runOnDemand(schedule, conversationStore, launchedBy)
    await markScheduleRun(schedule.id, { status: SCHEDULE_STATUS_OK })
  } catch (err) {
    console.error(`[schedules] Failed to run schedule ${schedule.id} on demand:`, err)
    await markScheduleRun(schedule.id, {
      status: SCHEDULE_STATUS_ERROR,
      error: err.message.slice(0, SCHEDULE_ERROR_MAX_LENGTH),
    }).catch(markErr => console.error('[schedules] Failed to store the run error:', markErr.message))
  }
}

export function startManualRun(schedule, conversationStore, { launchedBy = null } = {}) {
  return trackScheduleRun(schedule.id, () => runAndRecord(schedule, conversationStore, launchedBy))
}

export async function launchRoutine(routineId, scope, { conversationStore, launchedBy = null }) {
  const routine = await getRunnableRoutine(routineId, scope)
  if (!routine) return { routine: null, refusal: ROUTINE_LAUNCH_NOT_FOUND }
  if (!(await isChannelConfigured(LLM_CHANNEL_BOTS))) return { routine, refusal: ROUTINE_LAUNCH_NOT_CONFIGURED }
  if (isScheduleRunning(routine.id)) return { routine, refusal: ROUTINE_LAUNCH_RUNNING }

  startManualRun(routine, conversationStore, { launchedBy })

  return { routine, refusal: null }
}

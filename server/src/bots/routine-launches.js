import { SOPORTI_NAME } from '../constants.js'
import { listRoutines } from '../db/routines.js'
import { isScheduleRunning } from '../schedules/run-tracker.js'
import { describeRoutineSchedule } from './routines.js'

function summarizeRoutine(routine) {
  return {
    id: routine.id,
    title: routine.title,
    schedule: describeRoutineSchedule(routine),
    paused: routine.paused,
    running: isScheduleRunning(routine.id),
  }
}

export function bindRoutineLaunches(launchRoutine, { conversationStore, userId, from }) {
  const launchedBy = from?.name ?? SOPORTI_NAME

  return {
    list: async botId => (await listRoutines({ botId, userId })).map(summarizeRoutine),
    launch: ({ botId, routineId }) => launchRoutine(routineId, { botId, userId }, { conversationStore, launchedBy }),
  }
}

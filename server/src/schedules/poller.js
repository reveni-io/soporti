import { SCHEDULE_ERROR_MAX_LENGTH, SCHEDULE_STATUS_ERROR, SCHEDULE_STATUS_OK } from '../constants.js'
import { claimDueSchedules, markScheduleRun, markScheduleStarted } from '../db/schedules.js'
import { isConfigured } from '../llm/model.js'
import { computeNextRun } from './next-run.js'
import { runSchedule } from './runner.js'
import { isScheduleRunning, trackScheduleRun } from './run-tracker.js'
import { runBotRoutine } from '../bots/routine-runner.js'
import { launchRoutine } from './manual-run.js'

const POLL_INTERVAL_MS = 60_000
const MAX_RUNS_PER_TICK = 5

function log(icon, ...args) {
  const timestamp = new Date().toISOString().slice(11, 23)
  console.log(`[${timestamp}] [schedules] ${icon}`, ...args)
}

let intervalHandle = null

async function runDueSchedule(schedule, conversationStore) {
  await markScheduleStarted(schedule.id)

  if (schedule.botId) {
    const { posted } = await runBotRoutine(schedule, conversationStore, { launchRoutine })
    log(
      '✅',
      `Routine ${schedule.id} of bot ${schedule.botId} ${posted ? 'posted its report' : 'had nothing to report'}`
    )
    return
  }

  const { conversationId } = await runSchedule(schedule, conversationStore)
  if (!conversationId) {
    log('✅', `Schedule ${schedule.id} found nothing new in its input`)
    return
  }

  log('✅', `Schedule ${schedule.id} answered in conversation ${conversationId}`)
}

async function runClaimedSchedule(schedule, conversationStore) {
  if (isScheduleRunning(schedule.id)) {
    log('⏭️', `Schedule ${schedule.id} is still running: skipped this run`)
    return false
  }

  try {
    log('🚀', `Running schedule ${schedule.id}: "${schedule.question.slice(0, 80)}"`)
    await trackScheduleRun(schedule.id, () => runDueSchedule(schedule, conversationStore))
    await markScheduleRun(schedule.id, { status: SCHEDULE_STATUS_OK })
    return true
  } catch (err) {
    console.error(`[schedules] Failed to run schedule ${schedule.id}:`, err)
    await markScheduleRun(schedule.id, {
      status: SCHEDULE_STATUS_ERROR,
      error: err.message.slice(0, SCHEDULE_ERROR_MAX_LENGTH),
    }).catch(markErr => console.error('[schedules] Failed to store the run error:', markErr.message))
    return false
  }
}

export async function runPollOnce(conversationStore) {
  if (!(await isConfigured())) return { ran: 0 }

  const due = await claimDueSchedules(MAX_RUNS_PER_TICK, schedule => computeNextRun(schedule))
  const outcomes = await Promise.all(due.map(schedule => runClaimedSchedule(schedule, conversationStore)))

  return { ran: outcomes.filter(Boolean).length }
}

export function startSchedulePoller(conversationStore) {
  if (intervalHandle) return intervalHandle

  const tick = () => {
    runPollOnce(conversationStore).catch(err => console.error('[schedules] Poll failed:', err.message))
  }

  intervalHandle = setInterval(tick, POLL_INTERVAL_MS)
  intervalHandle.unref?.()
  tick()

  return intervalHandle
}

export function stopSchedulePoller() {
  if (!intervalHandle) return

  clearInterval(intervalHandle)
  intervalHandle = null
}

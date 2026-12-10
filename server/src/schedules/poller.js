import { SCHEDULE_ERROR_MAX_LENGTH, SCHEDULE_STATUS_ERROR, SCHEDULE_STATUS_OK } from '../constants.js'
import { claimDueSchedules, finishScheduleRun, requeueInterruptedSchedules } from '../db/schedules.js'
import { isConfigured } from '../llm/model.js'
import { computeNextRun } from './next-run.js'
import { runSchedule } from './runner.js'
import { trackScheduleRun } from './run-tracker.js'
import { runBotRoutine } from '../bots/routine-runner.js'

const POLL_INTERVAL_MS = 60_000
const MAX_RUNS_PER_TICK = 5
const INTERRUPTED_TWICE_ERROR = 'A restart interrupted this run twice. It runs again at its next scheduled time.'

function log(icon, ...args) {
  const timestamp = new Date().toISOString().slice(11, 23)
  console.log(`[${timestamp}] [schedules] ${icon}`, ...args)
}

let intervalHandle = null
let isStopped = false

async function runDueSchedule(schedule, conversationStore) {
  if (schedule.botId) {
    const { posted } = await runBotRoutine(schedule, conversationStore)
    log(
      '✅',
      `Routine ${schedule.id} of bot ${schedule.botId} ${posted ? 'posted its report' : 'had nothing to report'}`
    )
    return
  }

  const { conversationId } = await runSchedule(schedule, conversationStore)
  log('✅', `Schedule ${schedule.id} answered in conversation ${conversationId}`)
}

async function runClaimedSchedule(schedule, conversationStore) {
  try {
    log('🚀', `Running schedule ${schedule.id}: "${schedule.question.slice(0, 80)}"`)
    await runDueSchedule(schedule, conversationStore)
    await finishScheduleRun(schedule, { status: SCHEDULE_STATUS_OK })
    return true
  } catch (err) {
    console.error(`[schedules] Failed to run schedule ${schedule.id}:`, err)
    await finishScheduleRun(schedule, {
      status: SCHEDULE_STATUS_ERROR,
      error: err.message.slice(0, SCHEDULE_ERROR_MAX_LENGTH),
    }).catch(finishErr =>
      console.error(
        `[schedules] Failed to release schedule ${schedule.id}; it stays blocked until its marker goes stale:`,
        finishErr.message
      )
    )
    return false
  }
}

export async function runPollOnce(conversationStore) {
  if (!(await isConfigured())) return { ran: 0 }

  const due = await claimDueSchedules(MAX_RUNS_PER_TICK, schedule => computeNextRun(schedule))
  let ran = 0

  for (const schedule of due) {
    if (isStopped) break

    const isOk = await trackScheduleRun(schedule.id, () => runClaimedSchedule(schedule, conversationStore))
    if (isOk) ran++
  }

  return { ran }
}

export async function recoverInterruptedScheduleRuns() {
  const { requeued, abandoned } = await requeueInterruptedSchedules(INTERRUPTED_TWICE_ERROR)

  if (requeued > 0) log('🔁', `Re-queued ${requeued} routine run(s) a restart interrupted.`)
  if (abandoned > 0) log('⚠️', `Gave up on ${abandoned} routine run(s) a restart interrupted twice.`)
}

export function startSchedulePoller(conversationStore) {
  isStopped = false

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

  isStopped = true
  clearInterval(intervalHandle)
  intervalHandle = null
}

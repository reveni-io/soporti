import { SCHEDULE_STATUS_ERROR } from '../../../constants.js'
import { describeSchedule } from '../describe-schedule.js'

export const STATUS_RUNNING = 'running'
export const STATUS_PAUSED = 'paused'
export const STATUS_FAILING = 'failing'
export const STATUS_ACTIVE = 'active'

const STATUS_PREFIXES = {
  [STATUS_PAUSED]: 'Paused',
  [STATUS_FAILING]: 'Last run failed',
}

export function scheduleStatus(schedule) {
  if (schedule.running) return STATUS_RUNNING
  if (schedule.paused) return STATUS_PAUSED
  if (schedule.lastStatus === SCHEDULE_STATUS_ERROR) return STATUS_FAILING

  return STATUS_ACTIVE
}

export function describeRow(schedule) {
  const status = scheduleStatus(schedule)
  if (status === STATUS_RUNNING) return 'Running now…'

  const cadence = describeSchedule(schedule)
  const prefix = STATUS_PREFIXES[status]

  return prefix ? `${prefix} · ${cadence}` : cadence
}

export function runsReloadKey(schedule) {
  return `${schedule.lastRunAt}:${schedule.running}`
}

export function sharedWithLabel(count) {
  return count === 1 ? 'Shared with 1 person' : `Shared with ${count} people`
}

import {
  SCHEDULE_DAILY,
  SCHEDULE_HOURLY,
  SCHEDULE_INTERVAL_MINUTES,
  SCHEDULE_ONCE,
  SCHEDULE_WEEKDAYS,
  SCHEDULE_WEEKLY,
  WEEKDAY_LABELS,
} from '../../constants.js'

function pad(value) {
  return String(value).padStart(2, '0')
}

export function formatClock(hour, minute) {
  return `${pad(hour)}:${pad(minute)}`
}

export function describeSchedule({ frequency, hour, minute, weekday, monthDay, runDate }) {
  const time = formatClock(hour, minute)
  const interval = SCHEDULE_INTERVAL_MINUTES[frequency]

  if (frequency === SCHEDULE_HOURLY) return `Hourly at :${pad(minute)}`
  if (interval) return `Every ${interval} minutes from :${pad(minute % interval)}`
  if (frequency === SCHEDULE_DAILY) return `Daily at ${time}`
  if (frequency === SCHEDULE_WEEKDAYS) return `Every weekday at ${time}`
  if (frequency === SCHEDULE_WEEKLY) return `Weekly on ${WEEKDAY_LABELS[weekday]} at ${time}`
  if (frequency === SCHEDULE_ONCE) return `Once on ${runDate} at ${time}`

  return `Monthly on day ${monthDay} at ${time}`
}

export function formatRunTime(value) {
  if (!value) return ''

  return new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
}

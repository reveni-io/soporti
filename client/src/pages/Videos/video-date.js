import { ACTIVE_VIDEO_STATUSES, VIDEO_STAGES } from '../../constants.js'

const MS_PER_MINUTE = 60_000
const MINUTES_PER_HOUR = 60
const HOURS_PER_DAY = 24
const DAY_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' })
const DAY_AND_YEAR_FORMAT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

const RELATIVE_VERBS = {
  ...Object.fromEntries(ACTIVE_VIDEO_STATUSES.map(status => [status, 'Started'])),
  [VIDEO_STAGES.STORYBOARD]: 'Edited',
}

function describeElapsed(since, now) {
  const minutes = Math.floor((now - since) / MS_PER_MINUTE)
  const hours = Math.floor(minutes / MINUTES_PER_HOUR)
  const days = Math.floor(hours / HOURS_PER_DAY)

  if (minutes < 1) return 'just now'
  if (hours < 1) return `${minutes} min ago`
  if (days < 1) return `${hours} h ago`

  return days === 1 ? '1 day ago' : `${days} days ago`
}

function describeDay(day, now) {
  if (day.toDateString() === now.toDateString()) return 'Today'
  if (day.getFullYear() === now.getFullYear()) return DAY_FORMAT.format(day)

  return DAY_AND_YEAR_FORMAT.format(day)
}

export function describeVideoDate(video, now) {
  const verb = RELATIVE_VERBS[video.status]
  const dateTime = (verb && video.startedAt) || video.updatedAt
  const date = new Date(dateTime)
  const text = verb ? `${verb} ${describeElapsed(date, now)}` : describeDay(date, now)

  return { text, dateTime }
}

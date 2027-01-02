import { MS_PER_SECOND } from '../../../constants.js'

const SECONDS_PER_MINUTE = 60
const SECONDS_PER_HOUR = 3600
const MS_PER_MINUTE = MS_PER_SECOND * SECONDS_PER_MINUTE
const MS_PER_HOUR = MS_PER_SECOND * SECONDS_PER_HOUR
const HOURS_PER_DAY = 24
const MS_PER_DAY = MS_PER_HOUR * HOURS_PER_DAY
const CLOCK_OPTIONS = { hour: 'numeric', minute: '2-digit' }
const DAY_AND_CLOCK_OPTIONS = { ...CLOCK_OPTIONS, month: 'short', day: 'numeric' }
const YEAR_DAY_AND_CLOCK_OPTIONS = { ...DAY_AND_CLOCK_OPTIONS, year: 'numeric' }
const DAY_OPTIONS = { month: 'short', day: 'numeric' }
const YEAR_DAY_OPTIONS = { ...DAY_OPTIONS, year: 'numeric' }

function elapsedMs(from, to) {
  return Math.max(0, new Date(to) - new Date(from))
}

function startOfDay(value) {
  const date = new Date(value)

  date.setHours(0, 0, 0, 0)

  return date
}

export function calendarDaysBetween(from, to) {
  return Math.round((startOfDay(to) - startOfDay(from)) / MS_PER_DAY)
}

export function describeAgo(value, now) {
  const elapsed = elapsedMs(value, now)
  const hours = Math.floor(elapsed / MS_PER_HOUR)
  const minutes = Math.floor(elapsed / MS_PER_MINUTE)
  const days = calendarDaysBetween(value, now)

  if (minutes < 1) return 'just now'
  if (hours < 1) return `${minutes} min ago`
  if (hours < HOURS_PER_DAY || days === 0) return `${hours} h ago`

  return days === 1 ? 'yesterday' : `${days} days ago`
}

export function formatDuration(ms) {
  const totalSeconds = Math.floor(ms / MS_PER_SECOND)
  const hours = Math.floor(totalSeconds / SECONDS_PER_HOUR)
  const minutes = Math.floor((totalSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE)
  const seconds = totalSeconds % SECONDS_PER_MINUTE

  if (hours > 0) return `${hours} h ${minutes} min`
  if (minutes === 0) return `${seconds} s`

  return `${minutes} min`
}

export function formatPreciseDuration(ms) {
  const totalSeconds = Math.floor(ms / MS_PER_SECOND)
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE)
  const seconds = totalSeconds % SECONDS_PER_MINUTE

  if (totalSeconds >= SECONDS_PER_HOUR) return formatDuration(ms)
  if (minutes === 0) return `${seconds} s`

  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`
}

export function formatElapsed(from, now) {
  return formatDuration(elapsedMs(from, now))
}

export function formatPreciseElapsed(from, to) {
  return formatPreciseDuration(elapsedMs(from, to))
}

export function formatClock(value) {
  return new Date(value).toLocaleTimeString([], CLOCK_OPTIONS)
}

export function formatWhen(value, now) {
  const date = new Date(value)
  const today = new Date(now)

  if (date.toDateString() === today.toDateString()) return formatClock(value)
  if (date.getFullYear() !== today.getFullYear()) return date.toLocaleString([], YEAR_DAY_AND_CLOCK_OPTIONS)

  return date.toLocaleString([], DAY_AND_CLOCK_OPTIONS)
}

function formatDate(value, now) {
  const date = new Date(value)
  const isThisYear = date.getFullYear() === new Date(now).getFullYear()

  return date.toLocaleDateString([], isThisYear ? DAY_OPTIONS : YEAR_DAY_OPTIONS)
}

export function formatDayAndClock(value, now) {
  const days = calendarDaysBetween(value, now)
  const clock = formatClock(value)

  if (days === 0) return `today at ${clock}`
  if (days === 1) return `yesterday at ${clock}`

  return `${formatDate(value, now)} at ${clock}`
}

export function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

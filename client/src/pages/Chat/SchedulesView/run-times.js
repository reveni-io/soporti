import {
  BROWSER_TIMEZONE,
  SCHEDULE_INTERVAL_MINUTES,
  SCHEDULE_MONTHLY,
  SCHEDULE_ONCE,
  SCHEDULE_WEEKDAYS,
  SCHEDULE_WEEKLY,
} from '../../../constants.js'
import { formatClock } from '../describe-schedule.js'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const MINUTES_PER_HOUR = 60
const SEARCH_DAYS = 100
const SOON_MINUTES = 60
const WEEK_DAYS = 7
const FIRST_WORKING_DAY = 1
const LAST_WORKING_DAY = 5
const DEFAULT_RUN_COUNT = 3
const ISO_DATE_LENGTH = 10
const LABEL_LOCALE = 'en-GB'
const WALL_CLOCK_FORMAT = {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
}
const DAY_LABEL_FORMAT = { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }
const WEEKDAY_LABEL_FORMAT = { weekday: 'short', timeZone: 'UTC' }
const DATE_LABEL_FORMAT = { day: 'numeric', month: 'short', timeZone: 'UTC' }

function toWallClock(instant, timezone) {
  const parts = new Intl.DateTimeFormat('en-US', { ...WALL_CLOCK_FORMAT, timeZone: timezone }).formatToParts(instant)
  const part = type => Number(parts.find(candidate => candidate.type === type).value)

  return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'))
}

function startOfDay(wallMs) {
  return wallMs - (wallMs % DAY_MS)
}

function dayDistance(wallMs, wallNow) {
  return Math.round((startOfDay(wallMs) - startOfDay(wallNow)) / DAY_MS)
}

function wallLabel(wallMs, format) {
  return new Date(wallMs).toLocaleDateString(LABEL_LOCALE, format)
}

function describeDay(wallMs, wallNow) {
  const distance = dayDistance(wallMs, wallNow)

  if (distance === 0) return 'Today'
  if (distance === 1) return 'Tomorrow'
  if (distance === -1) return 'Yesterday'

  return wallLabel(wallMs, DAY_LABEL_FORMAT)
}

function wallTime(wallMs) {
  const date = new Date(wallMs)

  return formatClock(date.getUTCHours(), date.getUTCMinutes())
}

function matchesDay(draft, wallMs) {
  const date = new Date(wallMs)
  const weekday = date.getUTCDay()

  if (draft.frequency === SCHEDULE_WEEKDAYS) return weekday >= FIRST_WORKING_DAY && weekday <= LAST_WORKING_DAY
  if (draft.frequency === SCHEDULE_WEEKLY) return weekday === draft.weekday
  if (draft.frequency === SCHEDULE_MONTHLY) return date.getUTCDate() === draft.monthDay

  return true
}

function intervalRuns(draft, now, count) {
  const interval = SCHEDULE_INTERVAL_MINUTES[draft.frequency]
  const localMinute = new Date(toWallClock(now, draft.timezone)).getUTCMinutes()
  const elapsed = (localMinute - draft.minute + MINUTES_PER_HOUR) % interval
  const first = Math.floor(now.getTime() / MINUTE_MS) + interval - elapsed

  return Array.from({ length: count }, (_, index) => {
    return toWallClock(new Date((first + index * interval) * MINUTE_MS), draft.timezone)
  })
}

function dailyRuns(draft, wallNow, count) {
  const runs = []
  const today = startOfDay(wallNow)

  for (let offset = 0; offset < SEARCH_DAYS && runs.length < count; offset++) {
    const candidate = today + offset * DAY_MS + draft.hour * HOUR_MS + draft.minute * MINUTE_MS
    if (candidate > wallNow && matchesDay(draft, candidate)) runs.push(candidate)
  }

  return runs
}

function onceRuns(draft, wallNow) {
  const [year, month, day] = draft.runDate.split('-').map(Number)
  const run = Date.UTC(year, month - 1, day, draft.hour, draft.minute)

  return run > wallNow ? [run] : []
}

function runsFor(draft, now, count) {
  if (SCHEDULE_INTERVAL_MINUTES[draft.frequency]) return intervalRuns(draft, now, count)

  const wallNow = toWallClock(now, draft.timezone)
  if (draft.frequency === SCHEDULE_ONCE) return onceRuns(draft, wallNow)

  return dailyRuns(draft, wallNow, count)
}

export function todayIn(timezone, now = new Date()) {
  return new Date(toWallClock(now, timezone)).toISOString().slice(0, ISO_DATE_LENGTH)
}

export function upcomingRuns(draft, { count = DEFAULT_RUN_COUNT, now = new Date() } = {}) {
  const wallNow = toWallClock(now, draft.timezone)
  const runs = runsFor(draft, now, count)

  return runs.map(run => `${describeDay(run, wallNow)} ${wallTime(run)}`)
}

export function formatMoment(instant, { now = new Date(), timezone = BROWSER_TIMEZONE } = {}) {
  const wallMs = toWallClock(new Date(instant), timezone)

  return `${describeDay(wallMs, toWallClock(now, timezone))} ${wallTime(wallMs)}`
}

export function formatNextRunShort(instant, { now = new Date(), timezone = BROWSER_TIMEZONE } = {}) {
  const minutes = Math.ceil((new Date(instant).getTime() - now.getTime()) / MINUTE_MS)
  if (minutes <= 0) return 'Due'
  if (minutes < SOON_MINUTES) return `in ${minutes} min`

  const wallMs = toWallClock(new Date(instant), timezone)
  const distance = dayDistance(wallMs, toWallClock(now, timezone))
  if (distance === 0) return wallTime(wallMs)
  if (distance === 1) return 'Tomorrow'
  if (distance < WEEK_DAYS) return wallLabel(wallMs, WEEKDAY_LABEL_FORMAT)

  return wallLabel(wallMs, DATE_LABEL_FORMAT)
}

export function timezoneCity(timezone) {
  return timezone.split('/').pop().replaceAll('_', ' ')
}

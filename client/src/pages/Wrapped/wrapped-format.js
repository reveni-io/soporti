const LOCALE = 'en-GB'
const UTC = 'UTC'
const LONG_DAY_FORMAT = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', timeZone: UTC })
const SHORT_MONTH_LOCALE = 'en-US'
const MONTH_FORMAT = new Intl.DateTimeFormat(SHORT_MONTH_LOCALE, { month: 'short', timeZone: UTC })
const LONG_MONTH_FORMAT = new Intl.DateTimeFormat(LOCALE, { month: 'long', timeZone: UTC })
const HOUR_DIGITS = 2
const HOURS_PER_WORK_WEEK = 40
const MS_PER_DAY = 86_400_000
const DAYS_PER_MONTH = 30.44
const MONTHS_PER_YEAR = 12
const NAME_LIST_FORMAT = new Intl.ListFormat(LOCALE, { type: 'conjunction' })
const NUMBER_WORDS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']

const CHANNEL_LABELS = {
  web: 'Web chat',
  slack: 'Slack',
  schedule: 'Schedules',
  pr_review: 'Pull request reviews',
  pr_mention: 'PR mentions',
  pr_review_verify: 'Review verification',
  pr_review_reply: 'Review replies',
  auto_diagnose: 'Auto-diagnose',
  mcp: 'MCP',
  video_storyboard: 'Video storyboards',
  video: 'Videos',
  video_brief: 'Video briefs',
  analytics: 'Analytics',
}

const numberFormats = new Map()

function numberFormat(decimals) {
  if (!numberFormats.has(decimals)) {
    numberFormats.set(
      decimals,
      new Intl.NumberFormat(LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    )
  }

  return numberFormats.get(decimals)
}

function parseDay(isoDate) {
  return new Date(`${isoDate}T00:00:00Z`)
}

export function formatNumber(value, decimals = 0) {
  return numberFormat(decimals).format(value)
}

export function formatLongDay(isoDate) {
  return LONG_DAY_FORMAT.format(parseDay(isoDate))
}

export function formatShortDay(isoDate) {
  const day = parseDay(isoDate)

  return `${day.getUTCDate()} ${MONTH_FORMAT.format(day)}`
}

export function formatMonth(isoMonth) {
  return MONTH_FORMAT.format(parseDay(`${isoMonth}-01`))
}

export function formatLongMonth(isoMonth) {
  return LONG_MONTH_FORMAT.format(parseDay(`${isoMonth}-01`))
}

export function formatWorkWeeks(hours) {
  const weeks = hours / HOURS_PER_WORK_WEEK
  const rounded = Math.round(weeks)

  if (rounded === weeks) return `${rounded} working weeks`

  return rounded > weeks ? `Almost ${rounded} working weeks` : `Over ${rounded} working weeks`
}

export function formatPeriod(from, to) {
  const days = (parseDay(to) - parseDay(from)) / MS_PER_DAY + 1
  const months = Math.min(MONTHS_PER_YEAR, Math.max(1, Math.round(days / DAYS_PER_MONTH)))

  if (months === MONTHS_PER_YEAR) return 'A year'
  if (months === 1) return 'One month'

  return `${NUMBER_WORDS[months - 1]} months`
}

export function timeZoneCity(timeZone) {
  return timeZone.split('/').pop().replaceAll('_', ' ')
}

export function formatNames(names) {
  return NAME_LIST_FORMAT.format(names.map(String))
}

export function formatHour(hour) {
  return `${String(hour).padStart(HOUR_DIGITS, '0')}:00`
}

export function channelLabel(channel) {
  return CHANNEL_LABELS[channel] ?? channel
}

import { z } from 'zod'

const HOURS_PER_DAY = 24
const MONTH_RE = /^\d{4}-\d{2}$/

const day = z.iso.date()
const count = z.number().int().nonnegative()
const amount = z.number().nonnegative()
const name = z.string().trim().min(1)
const hour = z.number().int().min(0).max(HOURS_PER_DAY)

function isTimeZone(value) {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

const EDITION_SCHEMA = z
  .object({
    year: z.number().int(),
    from: day,
    to: day,
    timeZone: z.string().refine(isTimeZone, 'Unknown time zone'),
    totals: z.object({
      runs: count,
      agentHours: amount,
      people: count,
      modelRequests: count,
      medianRunSeconds: amount,
      errorRatePercent: amount,
    }),
    weeklyRuns: z.array(z.object({ week: day, runs: count })).min(2),
    weeklyPeople: z.object({ min: count, max: count, since: day }),
    channels: z.array(z.object({ channel: name, runs: count })).min(1),
    speed: z.object({ prReviewSeconds: amount, videoMinutes: amount }),
    reviews: z.object({
      prs: count,
      repos: count,
      topRepos: z.array(z.object({ repo: name, prs: count })).min(1),
      mostReviewed: z.object({
        repo: name,
        number: z.number().int().positive(),
        reviews: count,
        repoReviewsPerPr: amount,
      }),
      newcomer: z.object({ repo: name, prs: count, days: count }),
    }),
    diagnoses: z.object({
      tickets: count,
      medianSeconds: amount,
      agentHours: amount,
      perWorkingDay: amount,
      monthly: z.array(z.object({ month: z.string().regex(MONTH_RE), tickets: count, partial: z.boolean() })).min(1),
    }),
    zendesk: z.object({
      notes: count,
      ticketReads: count,
      fromSchedulesPercent: amount,
      peakWeek: z.object({ week: day, notes: count }),
    }),
    rushHour: z.object({
      busiestDay: z.object({ day: name, runs: count }),
      peakHours: z.array(hour).length(2),
      peakHourRuns: count,
      workingHours: z.object({ from: hour, to: hour, minRuns: count }),
      weekend: z.object({ saturday: count, sunday: count }),
      night: z.object({ minRuns: count, maxRuns: count }),
    }),
    awards: z.array(z.object({ award: name, winners: z.array(z.number().int().positive()).min(1), value: amount })),
  })
  .refine(edition => edition.from <= edition.to, { message: 'Must not start after "to"', path: ['from'] })

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function describeIssue(issue) {
  if (issue.path.length === 0) return issue.message

  return `${issue.path.join('.')}: ${issue.message}`
}

export function parseWrappedEdition(text) {
  if (typeof text !== 'string') return { error: '"edition" must be the edition JSON as text (empty to clear it).' }

  const trimmed = text.trim()
  if (trimmed === '') return { value: null }

  const json = parseJson(trimmed)
  if (json === undefined) return { error: 'The edition is not valid JSON.' }

  const result = EDITION_SCHEMA.safeParse(json)
  if (!result.success)
    return { error: `The edition does not match the format. ${describeIssue(result.error.issues[0])}.` }

  return { value: result.data }
}

export function parseVisibleUntil(value) {
  if (typeof value !== 'string') return { error: '"visibleUntil" must be a date (empty to clear it).' }

  const trimmed = value.trim()
  if (trimmed === '') return { value: null }
  if (!day.safeParse(trimmed).success) return { error: 'The date must look like 2027-01-15.' }

  return { value: trimmed }
}

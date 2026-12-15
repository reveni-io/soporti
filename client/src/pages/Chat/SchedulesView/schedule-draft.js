import { BROWSER_TIMEZONE, SCHEDULE_DAILY } from '../../../constants.js'
import { inputProblem, isSameInput, toInputPayload } from './schedule-input.js'

const DEFAULT_HOUR = 9
const DEFAULT_MINUTE = 0
const DEFAULT_WEEKDAY = 1
const DEFAULT_MONTH_DAY = 1
const DRAFT_FIELDS = ['title', 'question', 'profile', 'frequency', 'hour', 'minute', 'weekday', 'monthDay', 'timezone']

export const NEW_DRAFT_KEY = 'new'

export function draftCadence(schedule) {
  return {
    frequency: schedule.frequency,
    hour: schedule.hour ?? DEFAULT_HOUR,
    minute: schedule.minute ?? DEFAULT_MINUTE,
    weekday: schedule.weekday ?? DEFAULT_WEEKDAY,
    monthDay: schedule.monthDay ?? DEFAULT_MONTH_DAY,
    timezone: schedule.timezone,
  }
}

export function draftFromSchedule(schedule) {
  return {
    title: schedule.title ?? '',
    question: schedule.question,
    sources: schedule.sources ?? [],
    profile: schedule.profile,
    input: schedule.input ?? null,
    ...draftCadence(schedule),
  }
}

export function newDraft({ sources, profile }) {
  return draftFromSchedule({ question: '', sources, profile, frequency: SCHEDULE_DAILY, timezone: BROWSER_TIMEZONE })
}

export function applyExample(draft, example) {
  const { title, question, frequency, hour, minute, weekday, monthDay } = example

  return {
    ...draft,
    title,
    question,
    frequency,
    hour,
    minute,
    weekday: weekday ?? draft.weekday,
    monthDay: monthDay ?? draft.monthDay,
  }
}

function sameSources(first, second) {
  return first.length === second.length && first.every(source => second.includes(source))
}

export function isDraftChanged(draft, saved) {
  if (!sameSources(draft.sources, saved.sources)) return true
  if (!isSameInput(draft.input, saved.input)) return true

  return DRAFT_FIELDS.some(field => draft[field] !== saved[field])
}

export function draftProblem(draft) {
  if (draft.question.trim().length === 0) return 'Write the question first.'
  if (draft.sources.length === 0) return 'Pick at least one source.'

  return inputProblem(draft.input)
}

export function toScheduleInput(draft) {
  return { ...draft, title: draft.title.trim(), question: draft.question.trim(), input: toInputPayload(draft.input) }
}

export function scheduleName(schedule) {
  const title = schedule.title?.trim()
  if (title) return title

  return schedule.question.trim().split('\n')[0]
}

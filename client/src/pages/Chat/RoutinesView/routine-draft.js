import { SCHEDULE_ONCE } from '../../../constants.js'
import { todayIn } from '../SchedulesView/run-times.js'
import { draftCadence } from '../SchedulesView/schedule-draft.js'
import { inputProblem, isSameInput, toInputPayload } from '../SchedulesView/schedule-input.js'

const SAVED_FIELDS = ['title', 'instruction', 'frequency', 'hour', 'minute', 'weekday', 'monthDay', 'timezone']

export function draftFromRoutine(routine) {
  return {
    title: routine.title,
    instruction: routine.instruction,
    input: routine.input ?? null,
    ...draftCadence(routine),
    runDate: routine.runDate ?? todayIn(routine.timezone),
  }
}

export function routineDraftProblem(draft) {
  if (draft.title.trim().length === 0) return 'Give the routine a title.'
  if (draft.instruction.trim().length === 0) return 'Write what the routine should do.'
  if (draft.frequency === SCHEDULE_ONCE && !draft.runDate) return 'Pick the day it runs.'

  return inputProblem(draft.input)
}

export function toRoutineInput({ runDate, ...draft }) {
  return {
    ...draft,
    title: draft.title.trim(),
    instruction: draft.instruction.trim(),
    input: toInputPayload(draft.input),
    date: draft.frequency === SCHEDULE_ONCE ? runDate : null,
  }
}

export function isRoutineDraftChanged(draft, saved) {
  if (SAVED_FIELDS.some(field => draft[field] !== saved[field])) return true
  if (!isSameInput(draft.input, saved.input)) return true

  return draft.frequency === SCHEDULE_ONCE && draft.runDate !== saved.runDate
}

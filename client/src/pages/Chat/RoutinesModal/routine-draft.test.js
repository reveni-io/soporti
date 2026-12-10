import { describe, it, expect, vi, afterEach } from 'vitest'
import { draftFromRoutine, routineDraftProblem, toRoutineInput } from './routine-draft.js'

const ROUTINE = {
  title: 'Queue review',
  instruction: 'Review the tickets.',
  frequency: 'weekdays',
  minute: 0,
  hour: 17,
  weekday: null,
  monthDay: null,
  runDate: null,
  timezone: 'Europe/Madrid',
}

afterEach(() => {
  vi.useRealTimers()
})

describe('draftFromRoutine', () => {
  it('fills the unused timing with defaults and starts the day at today in the time zone of the routine', () => {
    vi.useFakeTimers({ now: new Date('2026-11-30T23:30:00Z') })

    expect(draftFromRoutine(ROUTINE)).toEqual({
      title: 'Queue review',
      instruction: 'Review the tickets.',
      frequency: 'weekdays',
      hour: 17,
      minute: 0,
      weekday: 1,
      monthDay: 1,
      timezone: 'Europe/Madrid',
      runDate: '2026-12-01',
    })
  })

  it('keeps the stored day of a one-off routine', () => {
    const draft = draftFromRoutine({ ...ROUTINE, frequency: 'once', runDate: '2026-12-02' })

    expect(draft.runDate).toBe('2026-12-02')
  })
})

describe('routineDraftProblem', () => {
  const draft = draftFromRoutine(ROUTINE)

  it('accepts a complete draft', () => {
    expect(routineDraftProblem(draft)).toBeNull()
  })

  it('asks for a title, an instruction and the day of a one-off routine', () => {
    expect(routineDraftProblem({ ...draft, title: '  ' })).toBe('Give the routine a title.')
    expect(routineDraftProblem({ ...draft, instruction: '' })).toBe('Write what the routine should do.')
    expect(routineDraftProblem({ ...draft, frequency: 'once', runDate: '' })).toBe('Pick the day it runs.')
  })
})

describe('toRoutineInput', () => {
  const draft = { ...draftFromRoutine(ROUTINE), title: '  Sweep ', instruction: ' Check. \n', runDate: '2026-12-02' }

  it('trims the text and sends no date for a repeating routine', () => {
    const input = toRoutineInput(draft)

    expect(input).toMatchObject({ title: 'Sweep', instruction: 'Check.', date: null })
    expect(input).not.toHaveProperty('runDate')
  })

  it('sends the day of a one-off routine as its date', () => {
    expect(toRoutineInput({ ...draft, frequency: 'once' }).date).toBe('2026-12-02')
  })
})

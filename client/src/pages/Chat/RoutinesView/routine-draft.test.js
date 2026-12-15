import { describe, it, expect, vi, afterEach } from 'vitest'
import { draftFromRoutine, isRoutineDraftChanged, routineDraftProblem, toRoutineInput } from './routine-draft.js'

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
      input: null,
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

describe('routine input', () => {
  it('keeps the input of the routine, asks for what it still needs and trims it before saving', () => {
    const input = { source: 'gmail', mode: 'each', query: '  ' }
    const draft = draftFromRoutine({ ...ROUTINE, input })

    expect(draft.input).toEqual(input)
    expect(routineDraftProblem(draft)).toBe('Write the Gmail search for the input.')
    expect(toRoutineInput({ ...draft, input: { ...input, query: ' label:legal ' } }).input).toEqual({
      ...input,
      query: 'label:legal',
    })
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

describe('isRoutineDraftChanged', () => {
  const saved = draftFromRoutine(ROUTINE)

  it('is false for an untouched draft', () => {
    expect(isRoutineDraftChanged({ ...saved }, saved)).toBe(false)
  })

  it('is true when any saved field differs', () => {
    expect(isRoutineDraftChanged({ ...saved, title: 'Other' }, saved)).toBe(true)
    expect(isRoutineDraftChanged({ ...saved, instruction: 'Other.' }, saved)).toBe(true)
    expect(isRoutineDraftChanged({ ...saved, hour: 8 }, saved)).toBe(true)
    expect(isRoutineDraftChanged({ ...saved, timezone: 'UTC' }, saved)).toBe(true)
    expect(isRoutineDraftChanged({ ...saved, input: { source: 'gmail', mode: 'each', query: 'x' } }, saved)).toBe(true)
  })

  it('ignores the day of a recurring routine but not the one of a one-off routine', () => {
    expect(isRoutineDraftChanged({ ...saved, runDate: '2030-01-01' }, saved)).toBe(false)

    const once = draftFromRoutine({ ...ROUTINE, frequency: 'once', runDate: '2026-12-02' })

    expect(isRoutineDraftChanged({ ...once, runDate: '2026-12-05' }, once)).toBe(true)
  })
})

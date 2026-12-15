import { describe, it, expect } from 'vitest'
import {
  applyExample,
  draftCadence,
  draftFromSchedule,
  draftProblem,
  isDraftChanged,
  newDraft,
  scheduleName,
  toScheduleInput,
} from './schedule-draft.js'

const SCHEDULE = {
  id: 3,
  title: null,
  question: 'Failed payments in the last 24h',
  sources: ['acme/api', 'integration:notion'],
  profile: 'tech',
  frequency: 'hourly',
  hour: null,
  minute: 15,
  weekday: null,
  monthDay: null,
  timezone: 'Europe/Madrid',
}

describe('draftFromSchedule', () => {
  it('fills the fields a frequency does not use with defaults so switching frequency starts somewhere sensible', () => {
    expect(draftFromSchedule(SCHEDULE)).toEqual({
      title: '',
      question: 'Failed payments in the last 24h',
      sources: ['acme/api', 'integration:notion'],
      profile: 'tech',
      input: null,
      frequency: 'hourly',
      hour: 9,
      minute: 15,
      weekday: 1,
      monthDay: 1,
      timezone: 'Europe/Madrid',
    })
  })
})

describe('newDraft', () => {
  it('starts a daily question at 09:00 with the given sources and profile', () => {
    expect(newDraft({ sources: ['yolo'], profile: 'support' })).toMatchObject({
      title: '',
      question: '',
      sources: ['yolo'],
      profile: 'support',
      frequency: 'daily',
      hour: 9,
      minute: 0,
    })
  })
})

describe('applyExample', () => {
  it('copies the question and the timing of the example and keeps the sources', () => {
    const draft = newDraft({ sources: ['yolo'], profile: 'support' })
    const example = { title: 'Digest', question: 'Q', frequency: 'weekly', weekday: 5, hour: 17, minute: 30 }

    expect(applyExample(draft, example)).toMatchObject({
      title: 'Digest',
      question: 'Q',
      frequency: 'weekly',
      weekday: 5,
      hour: 17,
      minute: 30,
      monthDay: 1,
      sources: ['yolo'],
    })
  })
})

describe('isDraftChanged', () => {
  it('ignores the order of the sources', () => {
    const saved = draftFromSchedule(SCHEDULE)

    expect(isDraftChanged({ ...saved, sources: ['integration:notion', 'acme/api'] }, saved)).toBe(false)
    expect(isDraftChanged({ ...saved, sources: ['acme/api'] }, saved)).toBe(true)
  })

  it('notices a change in any other field', () => {
    const saved = draftFromSchedule(SCHEDULE)

    expect(isDraftChanged(saved, saved)).toBe(false)
    expect(isDraftChanged({ ...saved, minute: 30 }, saved)).toBe(true)
    expect(isDraftChanged({ ...saved, title: 'Digest' }, saved)).toBe(true)
  })

  it('notices a change in the input', () => {
    const input = { source: 'gmail', mode: 'each', query: 'label:legal' }
    const saved = draftFromSchedule({ ...SCHEDULE, input })

    expect(saved.input).toEqual(input)
    expect(isDraftChanged({ ...saved, input: { ...input } }, saved)).toBe(false)
    expect(isDraftChanged({ ...saved, input: { ...input, mode: 'all' } }, saved)).toBe(true)
    expect(isDraftChanged({ ...saved, input: null }, saved)).toBe(true)
  })
})

describe('draftProblem', () => {
  it('asks for a question and for at least one source', () => {
    const draft = draftFromSchedule(SCHEDULE)

    expect(draftProblem({ ...draft, question: '   ' })).toBe('Write the question first.')
    expect(draftProblem({ ...draft, sources: [] })).toBe('Pick at least one source.')
    expect(draftProblem(draft)).toBeNull()
  })

  it('asks for what the input still needs', () => {
    const draft = { ...draftFromSchedule(SCHEDULE), input: { source: 'gmail', mode: 'each', query: '' } }

    expect(draftProblem(draft)).toBe('Write the Gmail search for the input.')
  })
})

describe('toScheduleInput', () => {
  it('trims the name and the question', () => {
    const draft = { ...draftFromSchedule(SCHEDULE), title: '  Digest ', question: ' Q \n' }

    expect(toScheduleInput(draft)).toMatchObject({ title: 'Digest', question: 'Q' })
  })

  it('sends the input with its gmail search trimmed', () => {
    const draft = { ...draftFromSchedule(SCHEDULE), input: { source: 'gmail', mode: 'all', query: ' label:legal ' } }

    expect(toScheduleInput(draft).input).toEqual({ source: 'gmail', mode: 'all', query: 'label:legal' })
  })
})

describe('scheduleName', () => {
  it('prefers the name and falls back to the first line of the question', () => {
    expect(scheduleName({ title: ' Digest ', question: 'Q' })).toBe('Digest')
    expect(scheduleName({ title: null, question: '  Failed payments?\nGroup them.' })).toBe('Failed payments?')
  })
})

describe('draftCadence', () => {
  it('fills the timing a frequency does not use with defaults', () => {
    expect(draftCadence({ frequency: 'hourly', minute: 15, timezone: 'UTC' })).toEqual({
      frequency: 'hourly',
      hour: 9,
      minute: 15,
      weekday: 1,
      monthDay: 1,
      timezone: 'UTC',
    })
  })
})

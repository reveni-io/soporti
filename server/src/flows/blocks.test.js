import { describe, it, expect } from 'vitest'
import { FLOW_LONG_TEXT_MAX_LENGTH, SCHEDULE_MONTH_DAY_MAX, SCHEDULE_WEEKDAY_MAX } from '../constants.js'
import { findMissingValue, parseBlockValues } from './blocks.js'

describe('parseBlockValues', () => {
  it('fills the fields left out with empty values and the first option', () => {
    const agent = { type: 'agent', title: 'Triage' }
    const condition = { type: 'condition', title: 'Is it urgent?' }
    const tickets = { type: 'zendesk_tickets', title: 'New tickets' }

    expect(parseBlockValues(agent, undefined)).toEqual({ value: { prompt: '', sources: [], outputs: [] } })
    expect(parseBlockValues(condition, {})).toEqual({ value: { field: '', operator: 'is', value: '' } })
    expect(parseBlockValues(tickets, {})).toEqual({ value: { view: null, mode: 'ticket' } })
  })

  it('keeps valid values and drops keys the block does not have', () => {
    const agent = { type: 'agent', title: 'Triage' }
    const values = { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'], extra: 1 }

    expect(parseBlockValues(agent, values)).toEqual({
      value: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
    })
  })

  it('keeps the id and the trimmed title of a Zendesk view', () => {
    const tickets = { type: 'zendesk_tickets', title: 'New tickets' }

    const result = parseBlockValues(tickets, { view: { id: 360001, title: '  Support inbox ' }, mode: 'message' })

    expect(result).toEqual({ value: { view: { id: '360001', title: 'Support inbox' }, mode: 'message' } })
  })

  it('keeps a reference to a field of another block', () => {
    const condition = { type: 'condition', title: 'Is it urgent?' }

    const result = parseBlockValues(condition, { field: '@triage.urgency', operator: 'is_not', value: 'high' })

    expect(result).toEqual({ value: { field: '@triage.urgency', operator: 'is_not', value: 'high' } })
  })

  it.each([
    [{ type: 'agent', title: 'Triage' }, { prompt: 42 }, '"What it has to do" in "Triage" must be text.'],
    [
      { type: 'agent', title: 'Triage' },
      { prompt: 'x'.repeat(FLOW_LONG_TEXT_MAX_LENGTH + 1) },
      `"What it has to do" in "Triage" is too long (max ${FLOW_LONG_TEXT_MAX_LENGTH} characters).`,
    ],
    [{ type: 'agent', title: 'Triage' }, { sources: 'zendesk' }, '"Can read" in "Triage" must be a list of up to'],
    [
      { type: 'agent', title: 'Triage' },
      { outputs: ['a', 'b', 'c', 'd'] },
      '"Gives back" in "Triage" must be a list of up to 3 names.',
    ],
    [
      { type: 'agent', title: 'Triage' },
      { outputs: ['Summary'] },
      '"Gives back" in "Triage" must use lowercase letters',
    ],
    [
      { type: 'agent', title: 'Triage' },
      { outputs: ['summary', 'summary'] },
      '"Gives back" in "Triage" cannot repeat a name.',
    ],
    [
      { type: 'condition', title: 'Is it urgent?' },
      { field: 'triage.urgency' },
      '"Look at" in "Is it urgent?" must look like @block.field.',
    ],
    [
      { type: 'condition', title: 'Is it urgent?' },
      { operator: 'equals' },
      '"Check" in "Is it urgent?" must be one of: is, is_not, contains.',
    ],
    [
      { type: 'zendesk_tickets', title: 'New tickets' },
      { view: { id: 'inbox' } },
      '"View" in "New tickets" needs the id of a Zendesk view.',
    ],
  ])('rejects an invalid value (%#)', (block, values, message) => {
    expect(parseBlockValues(block, values).error).toContain(message)
  })
})

describe('parseBlockValues on a block that picks something', () => {
  it('takes only the id of a Shortcut team as the team of a story', () => {
    const story = { type: 'shortcut_story', title: 'File it' }

    expect(parseBlockValues(story, { team: { id: '12' } })).toEqual({
      error: '"Team" in "File it" needs the id of a Shortcut team.',
    })
  })

  it('files a bug or a feature, or comments on a story, and nothing else', () => {
    const story = { type: 'shortcut_story', title: 'File it' }

    expect(['bug', 'feature', 'comment'].map(how => parseBlockValues(story, { how }).value?.how)).toEqual([
      'bug',
      'feature',
      'comment',
    ])
    expect(parseBlockValues(story, { how: 'chore' })).toEqual({
      error: '"What to do" in "File it" must be one of: bug, feature, comment.',
    })
  })

  it('only takes a guard that exists as the guard of a Guard block', () => {
    const guard = { type: 'guard', title: 'Legal check' }

    expect(parseBlockValues(guard, { guard: { id: 'legal', title: 'Legal' } })).toEqual({
      value: { guard: { id: 'legal', title: 'Legal' }, text: '' },
    })
    expect(parseBlockValues(guard, { guard: { id: 'other' } })).toEqual({
      error: '"Guard" in "Legal check" needs the id of a guard.',
    })
  })
})

describe('parseBlockValues on a schedule', () => {
  it('keeps a valid time, day and time zone', () => {
    const schedule = { type: 'schedule', title: 'Every Friday' }
    const values = { repeats: 'weekly', day: 5, at: '13:00', timezone: 'Europe/Madrid' }

    expect(parseBlockValues(schedule, values)).toEqual({ value: values })
  })

  it('fills the fields left out', () => {
    const schedule = { type: 'schedule', title: 'Every Friday' }

    expect(parseBlockValues(schedule, {})).toEqual({ value: { repeats: 'hourly', day: 1, at: '', timezone: '' } })
  })

  it.each([
    [
      { repeats: 'every_15_minutes' },
      '"Repeats" in "Every Friday" must be one of: hourly, daily, weekdays, weekly, monthly.',
    ],
    [{ at: '9:00' }, '"At" in "Every Friday" must be a time like 09:00.'],
    [
      { day: SCHEDULE_MONTH_DAY_MAX + 1 },
      `"Day" in "Every Friday" must be a number from 0 to ${SCHEDULE_MONTH_DAY_MAX}.`,
    ],
    [{ timezone: 'Mars/Olympus' }, '"Time zone" in "Every Friday" must be a time zone like Europe/Madrid.'],
    [
      { repeats: 'weekly', day: SCHEDULE_WEEKDAY_MAX + 1 },
      `"Day" in "Every Friday" must be a day of the week, from 0 (Sunday) to ${SCHEDULE_WEEKDAY_MAX}.`,
    ],
    [
      { repeats: 'monthly', day: 0 },
      `"Day" in "Every Friday" must be a day of the month, from 1 to ${SCHEDULE_MONTH_DAY_MAX}.`,
    ],
  ])('rejects an invalid value (%#)', (values, message) => {
    const schedule = { type: 'schedule', title: 'Every Friday' }

    expect(parseBlockValues(schedule, values).error).toBe(message)
  })
})

describe('parseBlockValues on a block that asks someone', () => {
  it('keeps the email of who answers in lowercase and waits a day unless told otherwise', () => {
    const approval = { type: 'approval', title: 'You say yes' }

    expect(parseBlockValues(approval, { who: ' Lead@Example.com ', text: '@draft.reply' })).toEqual({
      value: { who: 'lead@example.com', text: '@draft.reply', wait: 'day' },
    })
  })

  it('waits ten minutes unless told how long, and only the times it offers', () => {
    const block = { type: 'wait', title: 'Wait a bit' }

    expect(parseBlockValues(block, {})).toEqual({ value: { time: 'ten_minutes' } })
    expect(parseBlockValues(block, { time: 'week' })).toEqual({ value: { time: 'week' } })
    expect(parseBlockValues(block, { time: 'year' }).error).toBe(
      '"Wait for" in "Wait a bit" must be one of: ten_minutes, hour, day, week.'
    )
  })

  it('rejects who answers when it is not an email', () => {
    const approval = { type: 'approval', title: 'You say yes' }

    expect(parseBlockValues(approval, { who: 'the lead' }).error).toBe(
      '"Who answers" in "You say yes" must be an email address.'
    )
  })
})

describe('findMissingValue', () => {
  it('names the first required field left empty', () => {
    const block = { type: 'agent', title: 'Triage', values: { prompt: 'Read @ticket.body', sources: [], outputs: [] } }

    expect(findMissingValue(block)).toBe('Fill in "Gives back" in "Triage".')
  })

  it('takes a field holding only spaces as empty', () => {
    const block = { type: 'gmail_label', title: 'Label it', values: { label: '   ', remove: [] } }

    expect(findMissingValue(block)).toBe('Fill in "Label" in "Label it".')
  })

  it('asks for the value of an If / else that checks what a text contains, and lets "is" compare with nothing', () => {
    const condition = { type: 'condition', title: 'Urgent?' }

    expect(
      findMissingValue({ ...condition, values: { field: '@ticket.subject', operator: 'contains', value: '' } })
    ).toBe('Fill in "Value" in "Urgent?".')
    expect(
      findMissingValue({ ...condition, values: { field: '@ticket.subject', operator: 'is', value: '' } })
    ).toBeNull()
  })

  it('asks for the team of a new story, and for the story of a comment', () => {
    const story = { type: 'shortcut_story', title: 'File it' }
    const team = { id: '5f1c2b3a-0000-4000-8000-000000000001', title: 'Support' }

    expect(findMissingValue({ ...story, values: { how: 'bug', team: null, story: '', text: 'Broken' } })).toBe(
      'Fill in "Team" in "File it".'
    )
    expect(findMissingValue({ ...story, values: { how: 'comment', team: null, story: '', text: 'More' } })).toBe(
      'Fill in "Story" in "File it".'
    )
    expect(findMissingValue({ ...story, values: { how: 'feature', team, story: '', text: 'Idea' } })).toBeNull()
  })

  it('returns null when every required field has a value', () => {
    const block = {
      type: 'condition',
      title: 'Is it urgent?',
      values: { field: '@triage.urgency', operator: 'is', value: '' },
    }

    expect(findMissingValue(block)).toBeNull()
  })
})

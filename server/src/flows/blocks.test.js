import { describe, it, expect } from 'vitest'
import {
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_ASK_WAITS,
  FLOW_CONDITION_BLOCK,
  FLOW_EACH_MESSAGE_MODE,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_GMAIL_LABEL_BLOCK,
  FLOW_GUARD_BLOCK,
  FLOW_LONG_TEXT_MAX_LENGTH,
  FLOW_MAX_OUTPUTS,
  FLOW_OPERATOR_CONTAINS,
  FLOW_OPERATOR_IS,
  FLOW_OPERATOR_IS_NOT,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SHORTCUT_BUG,
  FLOW_SHORTCUT_COMMENT,
  FLOW_SHORTCUT_FEATURE,
  FLOW_SHORTCUT_STORY_BLOCK,
  FLOW_THREAD_MODE,
  FLOW_TICKET_MODE,
  FLOW_WAIT_BLOCK,
  FLOW_WAIT_TIMES,
  FLOW_ZENDESK_TICKETS_BLOCK,
  SCHEDULE_HOURLY,
  SCHEDULE_MONTHLY,
  SCHEDULE_MONTH_DAY_MAX,
  SCHEDULE_WEEKDAY_MAX,
  SCHEDULE_WEEKLY,
} from '../constants.js'
import { supportTeamFixture } from './__fixtures__/shortcut-team.js'
import { findMissingValue, parseBlockValues } from './blocks.js'

const WAIT_TIMES = Object.keys(FLOW_WAIT_TIMES)
const ASK_WAITS = Object.keys(FLOW_ASK_WAITS)

describe('parseBlockValues', () => {
  it('fills the fields left out with empty values and the first option', () => {
    const agent = { type: FLOW_AGENT_BLOCK, title: 'Triage' }
    const condition = { type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' }
    const tickets = { type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' }

    expect(parseBlockValues(agent, undefined)).toEqual({ value: { prompt: '', sources: [], outputs: [] } })
    expect(parseBlockValues(condition, {})).toEqual({ value: { field: '', operator: FLOW_OPERATOR_IS, value: '' } })
    expect(parseBlockValues(tickets, {})).toEqual({ value: { view: null, mode: FLOW_TICKET_MODE } })
  })

  it('keeps valid values and drops keys the block does not have', () => {
    const agent = { type: FLOW_AGENT_BLOCK, title: 'Triage' }
    const values = { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'], extra: 1 }

    expect(parseBlockValues(agent, values)).toEqual({
      value: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
    })
  })

  it('keeps the id and the trimmed title of a Zendesk view', () => {
    const tickets = { type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' }

    const result = parseBlockValues(tickets, {
      view: { id: 360001, title: '  Support inbox ' },
      mode: FLOW_EACH_MESSAGE_MODE,
    })

    expect(result).toEqual({ value: { view: { id: '360001', title: 'Support inbox' }, mode: FLOW_EACH_MESSAGE_MODE } })
  })

  it('cuts a long picked title between whole characters', () => {
    const tickets = { type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' }

    const result = parseBlockValues(tickets, { view: { id: 360001, title: `${'a'.repeat(199)}😀b` } })

    expect(result.value.view).toEqual({ id: '360001', title: 'a'.repeat(199) })
  })

  it('runs a Gmail flow once per conversation or for each new email, the values the editor saves', () => {
    const emails = { type: FLOW_GMAIL_EMAILS_BLOCK, title: 'New emails' }

    expect(parseBlockValues(emails, { query: 'label:legal', mode: FLOW_THREAD_MODE }).value.mode).toBe(FLOW_THREAD_MODE)
    expect(parseBlockValues(emails, { query: 'label:legal', mode: FLOW_EACH_MESSAGE_MODE }).value.mode).toBe(
      FLOW_EACH_MESSAGE_MODE
    )
    expect(parseBlockValues(emails, { query: 'label:legal', mode: FLOW_TICKET_MODE }).error).toBe(
      '"Run the flow" in "New emails" must be one of: thread, message.'
    )
  })

  it('keeps a reference to a field of another block', () => {
    const condition = { type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' }

    const result = parseBlockValues(condition, {
      field: '@triage.urgency',
      operator: FLOW_OPERATOR_IS_NOT,
      value: 'high',
    })

    expect(result).toEqual({ value: { field: '@triage.urgency', operator: FLOW_OPERATOR_IS_NOT, value: 'high' } })
  })

  it.each([
    [{ type: FLOW_AGENT_BLOCK, title: 'Triage' }, { prompt: 42 }, '"What it has to do" in "Triage" must be text.'],
    [
      { type: FLOW_AGENT_BLOCK, title: 'Triage' },
      { prompt: 'x'.repeat(FLOW_LONG_TEXT_MAX_LENGTH + 1) },
      `"What it has to do" in "Triage" is too long (max ${FLOW_LONG_TEXT_MAX_LENGTH} characters).`,
    ],
    [
      { type: FLOW_AGENT_BLOCK, title: 'Triage' },
      { sources: 'zendesk' },
      '"Can read" in "Triage" must be a list of up to',
    ],
    [
      { type: FLOW_AGENT_BLOCK, title: 'Triage' },
      { outputs: ['a', 'b', 'c', 'd'] },
      `"Gives back" in "Triage" must be a list of up to ${FLOW_MAX_OUTPUTS} names.`,
    ],
    [
      { type: FLOW_AGENT_BLOCK, title: 'Triage' },
      { outputs: ['Summary'] },
      '"Gives back" in "Triage" must use lowercase letters',
    ],
    [
      { type: FLOW_AGENT_BLOCK, title: 'Triage' },
      { outputs: ['summary', 'summary'] },
      '"Gives back" in "Triage" cannot repeat a name.',
    ],
    [
      { type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
      { field: 'triage.urgency' },
      '"Look at" in "Is it urgent?" must look like @block.field.',
    ],
    [
      { type: FLOW_CONDITION_BLOCK, title: 'Is it urgent?' },
      { operator: 'equals' },
      '"Check" in "Is it urgent?" must be one of: is, is_not, contains.',
    ],
    [
      { type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' },
      { view: { id: 'inbox' } },
      '"View" in "New tickets" needs the id of a Zendesk view.',
    ],
  ])('rejects an invalid value (%#)', (block, values, message) => {
    expect(parseBlockValues(block, values).error).toContain(message)
  })
})

describe('parseBlockValues on a block that picks something', () => {
  it('takes only the id of a Shortcut team as the team of a story', () => {
    const story = { type: FLOW_SHORTCUT_STORY_BLOCK, title: 'File it' }

    expect(parseBlockValues(story, { team: { id: '12' } })).toEqual({
      error: '"Team" in "File it" needs the id of a Shortcut team.',
    })
  })

  it('files a bug or a feature, or comments on a story, and nothing else', () => {
    const story = { type: FLOW_SHORTCUT_STORY_BLOCK, title: 'File it' }

    const actions = [FLOW_SHORTCUT_BUG, FLOW_SHORTCUT_FEATURE, FLOW_SHORTCUT_COMMENT]

    expect(actions.map(how => parseBlockValues(story, { how }).value?.how)).toEqual(actions)
    expect(parseBlockValues(story, { how: 'chore' })).toEqual({
      error: '"What to do" in "File it" must be one of: bug, feature, comment.',
    })
  })

  it('only takes a guard that exists as the guard of a Guard block', () => {
    const guard = { type: FLOW_GUARD_BLOCK, title: 'Legal check' }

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
    const schedule = { type: FLOW_SCHEDULE_BLOCK, title: 'Every Friday' }
    const values = { repeats: SCHEDULE_WEEKLY, day: 5, at: '13:00', timezone: 'Europe/Madrid' }

    expect(parseBlockValues(schedule, values)).toEqual({ value: values })
  })

  it('fills the fields left out', () => {
    const schedule = { type: FLOW_SCHEDULE_BLOCK, title: 'Every Friday' }

    expect(parseBlockValues(schedule, {})).toEqual({
      value: { repeats: SCHEDULE_HOURLY, day: 1, at: '', timezone: '' },
    })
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
      { repeats: SCHEDULE_WEEKLY, day: SCHEDULE_WEEKDAY_MAX + 1 },
      `"Day" in "Every Friday" must be a day of the week, from 0 (Sunday) to ${SCHEDULE_WEEKDAY_MAX}.`,
    ],
    [
      { repeats: SCHEDULE_MONTHLY, day: 0 },
      `"Day" in "Every Friday" must be a day of the month, from 1 to ${SCHEDULE_MONTH_DAY_MAX}.`,
    ],
  ])('rejects an invalid value (%#)', (values, message) => {
    const schedule = { type: FLOW_SCHEDULE_BLOCK, title: 'Every Friday' }

    expect(parseBlockValues(schedule, values).error).toBe(message)
  })
})

describe('parseBlockValues on a block that asks someone', () => {
  it('keeps the email of who answers in lowercase and waits a day unless told otherwise', () => {
    const approval = { type: FLOW_APPROVAL_BLOCK, title: 'You say yes' }

    expect(parseBlockValues(approval, { who: ' Lead@Example.com ', text: '@draft.reply' })).toEqual({
      value: { who: 'lead@example.com', text: '@draft.reply', wait: ASK_WAITS[0] },
    })
  })

  it('waits ten minutes unless told how long, and only the times it offers', () => {
    const block = { type: FLOW_WAIT_BLOCK, title: 'Wait a bit' }

    expect(parseBlockValues(block, {})).toEqual({ value: { time: WAIT_TIMES[0] } })
    expect(parseBlockValues(block, { time: WAIT_TIMES.at(-1) })).toEqual({ value: { time: WAIT_TIMES.at(-1) } })
    expect(parseBlockValues(block, { time: 'year' }).error).toBe(
      `"Wait for" in "Wait a bit" must be one of: ${WAIT_TIMES.join(', ')}.`
    )
  })

  it('rejects who answers when it is not an email', () => {
    const approval = { type: FLOW_APPROVAL_BLOCK, title: 'You say yes' }

    expect(parseBlockValues(approval, { who: 'the lead' }).error).toBe(
      '"Who answers" in "You say yes" must be an email address.'
    )
  })
})

describe('findMissingValue', () => {
  it('names the first required field left empty', () => {
    const block = {
      type: FLOW_AGENT_BLOCK,
      title: 'Triage',
      values: { prompt: 'Read @ticket.body', sources: [], outputs: [] },
    }

    expect(findMissingValue(block)).toBe('Fill in "Gives back" in "Triage".')
  })

  it('takes a field holding only spaces as empty', () => {
    const block = { type: FLOW_GMAIL_LABEL_BLOCK, title: 'Label it', values: { label: '   ', remove: [] } }

    expect(findMissingValue(block)).toBe('Fill in "Label" in "Label it".')
  })

  it('asks for the value of an If / else that checks what a text contains, and lets "is" compare with nothing', () => {
    const condition = { type: FLOW_CONDITION_BLOCK, title: 'Urgent?' }

    expect(
      findMissingValue({
        ...condition,
        values: { field: '@ticket.subject', operator: FLOW_OPERATOR_CONTAINS, value: '' },
      })
    ).toBe('Fill in "Value" in "Urgent?".')
    expect(
      findMissingValue({ ...condition, values: { field: '@ticket.subject', operator: FLOW_OPERATOR_IS, value: '' } })
    ).toBeNull()
  })

  it('asks for the team of a new story, and for the story of a comment', () => {
    const story = { type: FLOW_SHORTCUT_STORY_BLOCK, title: 'File it' }
    const team = supportTeamFixture

    expect(
      findMissingValue({ ...story, values: { how: FLOW_SHORTCUT_BUG, team: null, story: '', text: 'Broken' } })
    ).toBe('Fill in "Team" in "File it".')
    expect(
      findMissingValue({ ...story, values: { how: FLOW_SHORTCUT_COMMENT, team: null, story: '', text: 'More' } })
    ).toBe('Fill in "Story" in "File it".')
    expect(
      findMissingValue({ ...story, values: { how: FLOW_SHORTCUT_FEATURE, team, story: '', text: 'Idea' } })
    ).toBeNull()
  })

  it('returns null when every required field has a value', () => {
    const block = {
      type: FLOW_CONDITION_BLOCK,
      title: 'Is it urgent?',
      values: { field: '@triage.urgency', operator: FLOW_OPERATOR_IS, value: '' },
    }

    expect(findMissingValue(block)).toBeNull()
  })
})

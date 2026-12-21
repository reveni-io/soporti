import { describe, it, expect } from 'vitest'
import { findMissingValue, parseBlockValues } from './blocks.js'

const AGENT = { type: 'agent', title: 'Triage' }
const CONDITION = { type: 'condition', title: 'Is it urgent?' }
const TICKETS = { type: 'zendesk_tickets', title: 'New tickets' }

describe('parseBlockValues', () => {
  it('fills the fields left out with empty values and the first option', () => {
    expect(parseBlockValues(AGENT, undefined)).toEqual({ value: { prompt: '', sources: [], outputs: [] } })
    expect(parseBlockValues(CONDITION, {})).toEqual({ value: { field: '', operator: 'is', value: '' } })
    expect(parseBlockValues(TICKETS, {})).toEqual({ value: { view: null, mode: 'ticket' } })
  })

  it('keeps valid values and drops keys the block does not have', () => {
    const values = { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'], extra: 1 }

    expect(parseBlockValues(AGENT, values)).toEqual({
      value: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
    })
  })

  it('keeps the id and the trimmed title of a Zendesk view', () => {
    const result = parseBlockValues(TICKETS, { view: { id: 360001, title: '  Support inbox ' }, mode: 'message' })

    expect(result).toEqual({ value: { view: { id: '360001', title: 'Support inbox' }, mode: 'message' } })
  })

  it('keeps a reference to a field of another block', () => {
    const result = parseBlockValues(CONDITION, { field: '@triage.urgency', operator: 'is_not', value: 'high' })

    expect(result).toEqual({ value: { field: '@triage.urgency', operator: 'is_not', value: 'high' } })
  })

  it.each([
    [AGENT, { prompt: 42 }, '"What it has to do" in "Triage" must be text.'],
    [AGENT, { prompt: 'x'.repeat(4001) }, '"What it has to do" in "Triage" is too long (max 4000 characters).'],
    [AGENT, { sources: 'zendesk' }, '"Can read" in "Triage" must be a list of up to'],
    [AGENT, { outputs: ['a', 'b', 'c', 'd'] }, '"Gives back" in "Triage" must be a list of up to 3 names.'],
    [AGENT, { outputs: ['Summary'] }, '"Gives back" in "Triage" must use lowercase letters'],
    [AGENT, { outputs: ['summary', 'summary'] }, '"Gives back" in "Triage" cannot repeat a name.'],
    [CONDITION, { field: 'triage.urgency' }, '"Look at" in "Is it urgent?" must look like @block.field.'],
    [CONDITION, { operator: 'equals' }, '"Check" in "Is it urgent?" must be one of: is, is_not, contains.'],
    [TICKETS, { view: { id: 'inbox' } }, '"View" in "New tickets" needs the numeric id of a Zendesk view.'],
  ])('rejects an invalid value (%#)', (block, values, message) => {
    expect(parseBlockValues(block, values).error).toContain(message)
  })
})

describe('findMissingValue', () => {
  it('names the first required field left empty', () => {
    const block = { ...AGENT, values: { prompt: 'Read @ticket.body', sources: [], outputs: [] } }

    expect(findMissingValue(block)).toBe('Fill in "Gives back" in "Triage".')
  })

  it('returns null when every required field has a value', () => {
    const block = { ...CONDITION, values: { field: '@triage.urgency', operator: 'is', value: '' } }

    expect(findMissingValue(block)).toBeNull()
  })
})

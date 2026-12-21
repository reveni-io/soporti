import { describe, it, expect } from 'vitest'
import { formatWhen } from '../block-catalog.js'
import { describeStep, formatValues, runStatus, runTitle } from './run-summary.js'

const AT = '2026-12-18T09:00:00.000Z'

describe('runTitle', () => {
  it('names a run after its ticket, its schedule or its number', () => {
    expect(runTitle({ id: 1, trigger: { subject: 'My order arrived broken' } })).toBe('My order arrived broken')
    expect(runTitle({ id: 2, trigger: { at: AT, since: '' } })).toBe(`Scheduled for ${formatWhen(AT)}`)
    expect(runTitle({ id: 3, trigger: {} })).toBe('Run 3')
  })
})

describe('runStatus', () => {
  it('says how a run went, with why it stopped', () => {
    expect(runStatus({ status: 'done', error: null })).toEqual({ label: 'Done', tone: 'good' })
    expect(runStatus({ status: 'failed', error: 'Slack said not_in_channel.' })).toEqual({
      label: 'Failed: Slack said not_in_channel.',
      tone: 'bad',
    })
    expect(runStatus({ status: 'waiting', error: null })).toEqual({ label: 'Waiting for an answer', tone: 'live' })
  })
})

describe('formatValues', () => {
  it('lists what a block gave, one field a line', () => {
    expect(formatValues({ urgency: 'high', tags: ['a'] })).toBe('urgency: high\ntags: ["a"]')
    expect(formatValues({})).toBe('Nothing')
    expect(formatValues(undefined)).toBe('Nothing')
  })
})

describe('describeStep', () => {
  const blocks = [{ id: 'c', title: 'Is it urgent?' }]

  it('says which way a block went, or the first thing it gave', () => {
    expect(describeStep({ blockId: 'c', port: 'yes', values: {} }, blocks)).toEqual({
      title: 'Is it urgent?',
      told: 'Went to Yes',
    })
    expect(describeStep({ blockId: 'c', port: 'out', values: { summary: 'Two items missing.' } }, blocks).told).toBe(
      'Two items missing.'
    )
    expect(describeStep({ blockId: 'c', port: 'out', values: {} }, blocks).told).toBe('')
  })

  it('names a block that was removed from the flow after the run', () => {
    expect(describeStep({ blockId: 'z', values: { count: 2 } }, blocks)).toEqual({
      title: 'A block that is no longer in the flow (z)',
      told: '2',
    })
  })
})

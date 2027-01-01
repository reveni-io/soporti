import { describe, it, expect } from 'vitest'
import { formatWhen } from './block-catalog.js'
import {
  describeNotReached,
  describeRunning,
  describeStep,
  describeTime,
  describeWrapUp,
  findAgentOfStep,
  markRun,
  formatValues,
  runStatus,
  runTitle,
} from './run-summary.js'

describe('runTitle', () => {
  it('names a run after its ticket, its schedule or its number', () => {
    const at = '2026-12-18T09:00:00.000Z'

    expect(runTitle({ id: 1, trigger: { subject: 'My order arrived broken' } })).toBe('My order arrived broken')
    expect(runTitle({ id: 2, trigger: { at, since: '' } })).toBe(`Scheduled for ${formatWhen(at)}`)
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
    expect(runStatus({ status: 'waiting', error: null })).toEqual({ label: 'Waiting', tone: 'live' })
  })
})

describe('formatValues', () => {
  it('lists what a block gave, one field a line', () => {
    expect(formatValues({ urgency: 'high', tags: ['a'] })).toBe('urgency: high\ntags: ["a"]')
    expect(formatValues({})).toBe('Nothing')
    expect(formatValues(undefined)).toBe('Nothing')
  })

  it('writes a time the way the rest of the page does, not as it is stored', () => {
    const at = '2026-12-30T10:19:38.000Z'

    expect(formatValues({ at, since: '' })).toBe(`at: ${formatWhen(at)}\nsince: `)
    expect(formatValues({ at })).not.toContain('T10:19')
  })

  it('leaves a text that only starts with a time as it was written', () => {
    const body = '2026-12-30T10:19:38Z ERROR payment failed'

    expect(formatValues({ body })).toBe(`body: ${body}`)
  })
})

describe('findAgentOfStep', () => {
  it('finds the agent that took a step, and nothing for a step of another block', () => {
    const agent = { id: 'b', type: 'agent', values: { sources: ['zendesk'] } }
    const blocks = [agent, { id: 'c', type: 'condition', values: {} }]

    expect(findAgentOfStep({ blockId: 'b' }, blocks)).toEqual(agent)
    expect(findAgentOfStep({ blockId: 'c' }, blocks)).toBeNull()
    expect(findAgentOfStep({ blockId: 'gone' }, blocks)).toBeNull()
  })
})

describe('describeStep', () => {
  it('says which way a block went, or the first thing it gave', () => {
    const blocks = [{ id: 'c', title: 'Is it urgent?' }]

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
    const blocks = [{ id: 'c', title: 'Is it urgent?' }]

    expect(describeStep({ blockId: 'z', values: { count: 2 } }, blocks)).toEqual({
      title: 'A block that is no longer in the flow (z)',
      told: '2',
    })
  })
})

describe('describeWrapUp', () => {
  it('says when an agent ran out of turns and answered with what it had', () => {
    expect(describeWrapUp({ took: 400, wrappedUp: true })).toBe('Ran out of turns, so it answered with what it had')
    expect(describeWrapUp({ took: 400 })).toBe('')
  })
})

describe('describeTime', () => {
  it('says how long a block took, roughly', () => {
    expect(describeTime({})).toBe('')
    expect(describeTime({ took: 400 })).toBe('Took under 1 s')
    expect(describeTime({ took: 12_400 })).toBe('Took 12 s')
    expect(describeTime({ took: 150_000 })).toBe('Took 3 min')
  })

  it('says how long a block that asks waited, instead of how long it took', () => {
    expect(describeTime({ took: 30, waited: 9_000_000 })).toBe('Waited 3 h')
    expect(describeTime({ took: 30, waited: 172_800_000 })).toBe('Waited 2 d')
  })
})

describe('markRun', () => {
  it('marks the block a run stopped at, none when it was stopped from outside, and the blocks it waits on', () => {
    const steps = [
      { blockId: 'a', port: 'out', values: {} },
      { blockId: 'b', values: {} },
    ]

    expect(markRun({ status: 'stopped', steps: [steps[0], { ...steps[1], stopped: true }] })).toEqual({
      blocks: { a: 'done', b: 'stopped' },
      ports: new Set(['a:out']),
    })
    expect(markRun({ status: 'waiting', steps, waitingAt: ['c', 'd'] }).blocks).toEqual({
      a: 'done',
      b: 'done',
      c: 'waiting',
      d: 'waiting',
    })
    expect(markRun({ status: 'stopped', error: 'You stopped the test.', steps }).blocks).toEqual({
      a: 'done',
      b: 'done',
    })
    expect(markRun({ status: 'stopped', steps: [] })).toEqual({ blocks: {}, ports: new Set() })
  })
})

describe('describeRunning', () => {
  it('says whether the flow runs on its own and how', () => {
    const ticketGraph = { blocks: [{ id: 'a', type: 'zendesk_tickets' }] }
    const scheduleGraph = { blocks: [{ id: 'a', type: 'schedule' }] }

    expect(describeRunning({ enabled: false, graph: ticketGraph })).toBe('Off, it runs only when you run it')
    expect(describeRunning({ enabled: true, graph: ticketGraph })).toBe('On, looks for new tickets every 5 minutes')
    expect(describeRunning({ enabled: true, graph: scheduleGraph })).toBe('On, runs on its schedule')
    expect(describeRunning({ enabled: true, graph: { blocks: [{ id: 'a', type: 'gmail_emails' }] } })).toBe(
      'On, looks for new emails every 5 minutes'
    )
  })
})

describe('describeNotReached', () => {
  it('names the blocks an ended run never got to', () => {
    const blocks = [
      { id: 'a', title: 'New tickets' },
      { id: 'b', title: 'Slack message' },
      { id: 'c', title: 'Zendesk note' },
    ]

    const steps = [{ blockId: 'a' }, { blockId: 'c' }]

    expect(describeNotReached({ status: 'done', steps }, blocks)).toBe(
      'Not reached: “Slack message”. This run went the other way.'
    )
    expect(describeNotReached({ status: 'failed', steps: [{ blockId: 'a' }] }, blocks)).toBe(
      'Not reached: “Slack message”, “Zendesk note”.'
    )
    expect(describeNotReached({ status: 'running', steps: null }, blocks)).toBe('')
    expect(describeNotReached({ status: 'done', steps: [...steps, { blockId: 'b' }] }, blocks)).toBe('')
  })
})

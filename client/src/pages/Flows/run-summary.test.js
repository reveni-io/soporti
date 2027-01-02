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
import {
  FLOW_AGENT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_OUT_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_SCHEDULE_BLOCK,
  FLOW_YES_PORT,
  FLOW_ZENDESK_TICKETS_BLOCK,
  MS_PER_DAY,
  MS_PER_HOUR,
  MS_PER_MINUTE,
  MS_PER_SECOND,
} from '../../constants.js'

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
    expect(runStatus({ status: FLOW_RUN_DONE, error: null })).toEqual({ label: 'Done', tone: 'good' })
    expect(runStatus({ status: FLOW_RUN_FAILED, error: 'Slack said not_in_channel.' })).toEqual({
      label: 'Failed: Slack said not_in_channel.',
      tone: 'bad',
    })
    expect(runStatus({ status: FLOW_RUN_WAITING, error: null })).toEqual({ label: 'Waiting', tone: 'live' })
    expect(runStatus({ status: FLOW_RUN_RUNNING, error: null })).toEqual({ label: 'Running', tone: 'live' })
    expect(runStatus({ status: FLOW_RUN_STOPPED, error: null })).toEqual({ label: 'Stopped', tone: 'bad' })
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
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, values: { sources: ['zendesk'] } }
    const blocks = [agent, { id: 'c', type: FLOW_CONDITION_BLOCK, values: {} }]

    expect(findAgentOfStep({ blockId: 'b' }, blocks)).toEqual(agent)
    expect(findAgentOfStep({ blockId: 'c' }, blocks)).toBeNull()
    expect(findAgentOfStep({ blockId: 'gone' }, blocks)).toBeNull()
  })
})

describe('describeStep', () => {
  it('says which way a block went, or the first thing it gave', () => {
    const blocks = [{ id: 'c', title: 'Is it urgent?' }]

    expect(describeStep({ blockId: 'c', port: FLOW_YES_PORT, values: {} }, blocks)).toEqual({
      title: 'Is it urgent?',
      told: 'Went to Yes',
    })
    expect(
      describeStep({ blockId: 'c', port: FLOW_OUT_PORT, values: { summary: 'Two items missing.' } }, blocks).told
    ).toBe('Two items missing.')
    expect(describeStep({ blockId: 'c', port: FLOW_OUT_PORT, values: {} }, blocks).told).toBe('')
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
    expect(describeTime({ took: 12.4 * MS_PER_SECOND })).toBe('Took 12 s')
    expect(describeTime({ took: 2.5 * MS_PER_MINUTE })).toBe('Took 3 min')
  })

  it('moves up a unit when rounding reaches the next one', () => {
    expect(describeTime({ took: 59.4 * MS_PER_SECOND })).toBe('Took 59 s')
    expect(describeTime({ took: 59.6 * MS_PER_SECOND })).toBe('Took 1 min')
    expect(describeTime({ took: 59.5 * MS_PER_MINUTE })).toBe('Took 1 h')
    expect(describeTime({ waited: 23.6 * MS_PER_HOUR })).toBe('Waited 1 d')
  })

  it('says how long a block that asks waited, instead of how long it took', () => {
    expect(describeTime({ took: 30, waited: 2.5 * MS_PER_HOUR })).toBe('Waited 3 h')
    expect(describeTime({ took: 30, waited: 2 * MS_PER_DAY })).toBe('Waited 2 d')
  })
})

describe('markRun', () => {
  it('marks the block a run stopped at, none when it was stopped from outside, and the blocks it waits on', () => {
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: {} },
      { blockId: 'b', values: {} },
    ]

    expect(markRun({ status: FLOW_RUN_STOPPED, steps: [steps[0], { ...steps[1], stopped: true }] })).toEqual({
      blocks: { a: FLOW_RUN_DONE, b: FLOW_RUN_STOPPED },
      ports: new Set([`a:${FLOW_OUT_PORT}`]),
    })
    expect(markRun({ status: FLOW_RUN_WAITING, steps, waitingAt: ['c', 'd'] }).blocks).toEqual({
      a: FLOW_RUN_DONE,
      b: FLOW_RUN_DONE,
      c: FLOW_RUN_WAITING,
      d: FLOW_RUN_WAITING,
    })
    expect(markRun({ status: FLOW_RUN_STOPPED, error: 'You stopped the test.', steps }).blocks).toEqual({
      a: FLOW_RUN_DONE,
      b: FLOW_RUN_DONE,
    })
    expect(markRun({ status: FLOW_RUN_STOPPED, steps: [] })).toEqual({ blocks: {}, ports: new Set() })
  })
})

describe('describeRunning', () => {
  it('says whether the flow runs on its own and how', () => {
    const ticketGraph = { blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK }] }
    const scheduleGraph = { blocks: [{ id: 'a', type: FLOW_SCHEDULE_BLOCK }] }

    expect(describeRunning({ enabled: false, graph: ticketGraph })).toBe('Off, it runs only when you run it')
    expect(describeRunning({ enabled: true, graph: ticketGraph })).toBe('On, looks for new tickets every 5 minutes')
    expect(describeRunning({ enabled: true, graph: scheduleGraph })).toBe('On, runs on its schedule')
    expect(describeRunning({ enabled: true, graph: { blocks: [{ id: 'a', type: FLOW_GMAIL_EMAILS_BLOCK }] } })).toBe(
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

    expect(describeNotReached({ status: FLOW_RUN_DONE, steps }, blocks)).toBe(
      'Not reached: “Slack message”. This run went the other way.'
    )
    expect(describeNotReached({ status: FLOW_RUN_FAILED, steps: [{ blockId: 'a' }] }, blocks)).toBe(
      'Not reached: “Slack message”, “Zendesk note”.'
    )
    expect(describeNotReached({ status: FLOW_RUN_RUNNING, steps: null }, blocks)).toBe('')
    expect(describeNotReached({ status: FLOW_RUN_DONE, steps: [...steps, { blockId: 'b' }] }, blocks)).toBe('')
  })
})

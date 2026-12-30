import { describe, it, expect } from 'vitest'
import { describeLastRun } from './last-run.js'
import { formatWhen } from '../block-catalog.js'

function flowWith(lastRun) {
  return { id: 3, graph: { blocks: [{ id: 'c', title: 'Slack message' }], lines: [] }, lastRun }
}

describe('describeLastRun', () => {
  it('says nothing for a flow that never ran', () => {
    expect(describeLastRun(flowWith(null))).toBeNull()
  })

  it('links a run waiting on you to the question', () => {
    const started = '2026-12-21T09:00:00.000Z'
    const run = { status: 'waiting', startedAt: started, askId: 8, askKind: 'approval', blockId: 'c' }

    expect(describeLastRun(flowWith(run))).toEqual({
      when: formatWhen(started),
      label: 'Waiting for your yes',
      to: '/flows/asks/8',
    })
    expect(describeLastRun(flowWith({ ...run, askKind: 'question' })).label).toBe('Waiting for your answer')
  })

  it('links every other run to the runs, naming the block a run stopped at', () => {
    const started = '2026-12-21T09:00:00.000Z'
    const run = { status: 'done', startedAt: started, askId: null, blockId: 'c' }

    expect(describeLastRun(flowWith(run))).toEqual({
      when: formatWhen(started),
      label: 'See what it did',
      to: '/flows/3/runs',
    })
    expect(describeLastRun(flowWith({ ...run, status: 'waiting' })).label).toBe('Waiting')
    expect(describeLastRun(flowWith({ ...run, status: 'running' })).label).toBe('Running now')
    expect(describeLastRun(flowWith({ ...run, status: 'failed' })).label).toBe('Failed at “Slack message”')
    expect(describeLastRun(flowWith({ ...run, status: 'stopped', blockId: null })).label).toBe('Stopped')
  })
})

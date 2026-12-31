import { describe, it, expect } from 'vitest'
import { describeLastRun } from './last-run.js'
import { flowAskPath, flowRunsPath, formatWhen } from '../block-catalog.js'

describe('describeLastRun', () => {
  it('says nothing for a flow that never ran', () => {
    const flow = { id: 3, graph: { blocks: [{ id: 'c', title: 'Slack message' }], lines: [] }, lastRun: null }

    expect(describeLastRun(flow)).toBeNull()
  })

  it('links a run waiting on you to the question', () => {
    const started = '2026-12-21T09:00:00.000Z'
    const graph = { blocks: [{ id: 'c', title: 'Slack message' }], lines: [] }
    const run = { status: 'waiting', startedAt: started, askId: 8, askKind: 'approval', blockId: 'c' }

    expect(describeLastRun({ id: 3, graph, lastRun: run })).toEqual({
      when: formatWhen(started),
      label: 'Waiting for your yes',
      to: flowAskPath(8),
    })
    expect(describeLastRun({ id: 3, graph, lastRun: { ...run, askKind: 'question' } }).label).toBe(
      'Waiting for your answer'
    )
  })

  it('links every other run to the runs, naming the block a run stopped at', () => {
    const started = '2026-12-21T09:00:00.000Z'
    const graph = { blocks: [{ id: 'c', title: 'Slack message' }], lines: [] }
    const run = { status: 'done', startedAt: started, askId: null, blockId: 'c' }

    expect(describeLastRun({ id: 3, graph, lastRun: run })).toEqual({
      when: formatWhen(started),
      label: 'See what it did',
      to: flowRunsPath(3),
    })
    expect(describeLastRun({ id: 3, graph, lastRun: { ...run, status: 'waiting' } }).label).toBe('Waiting')
    expect(describeLastRun({ id: 3, graph, lastRun: { ...run, status: 'running' } }).label).toBe('Running now')
    expect(describeLastRun({ id: 3, graph, lastRun: { ...run, status: 'failed' } }).label).toBe(
      'Failed at “Slack message”'
    )
    expect(describeLastRun({ id: 3, graph, lastRun: { ...run, status: 'stopped', blockId: null } }).label).toBe(
      'Stopped'
    )
  })
})

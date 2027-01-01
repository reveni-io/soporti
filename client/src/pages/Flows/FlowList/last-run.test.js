import { describe, it, expect } from 'vitest'
import { describeLastRun } from './last-run.js'
import { flowAskPath, flowRunsPath, formatWhen } from '../block-catalog.js'
import {
  FLOW_ASK_APPROVAL,
  FLOW_ASK_QUESTION,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
} from '../../../constants.js'

describe('describeLastRun', () => {
  it('says nothing for a flow that never ran', () => {
    const flow = { id: 3, lastRun: null }

    expect(describeLastRun(flow)).toBeNull()
  })

  it('links a run waiting on you to the question', () => {
    const started = '2026-12-21T09:00:00.000Z'
    const run = {
      status: FLOW_RUN_WAITING,
      startedAt: started,
      askId: 8,
      askKind: FLOW_ASK_APPROVAL,
      blockTitle: 'Slack message',
    }

    expect(describeLastRun({ id: 3, lastRun: run })).toEqual({
      when: formatWhen(started),
      label: 'Waiting for your yes',
      to: flowAskPath(8),
    })
    expect(describeLastRun({ id: 3, lastRun: { ...run, askKind: FLOW_ASK_QUESTION } }).label).toBe(
      'Waiting for your answer'
    )
  })

  it('links every other run to the runs, naming the block a run stopped at', () => {
    const started = '2026-12-21T09:00:00.000Z'
    const run = { status: FLOW_RUN_DONE, startedAt: started, askId: null, blockTitle: 'Slack message' }

    expect(describeLastRun({ id: 3, lastRun: run })).toEqual({
      when: formatWhen(started),
      label: 'See what it did',
      to: flowRunsPath(3),
    })
    expect(describeLastRun({ id: 3, lastRun: { ...run, status: FLOW_RUN_WAITING } }).label).toBe('Waiting')
    expect(describeLastRun({ id: 3, lastRun: { ...run, status: FLOW_RUN_RUNNING } }).label).toBe('Running now')
    expect(describeLastRun({ id: 3, lastRun: { ...run, status: FLOW_RUN_FAILED } }).label).toBe(
      'Failed at “Slack message”'
    )
    expect(describeLastRun({ id: 3, lastRun: { ...run, status: FLOW_RUN_STOPPED, blockTitle: null } }).label).toBe(
      'Stopped'
    )
  })
})

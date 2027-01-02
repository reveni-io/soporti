import { describe, it, expect } from 'vitest'
import { describeTest, describeTestStep, lastStepOf, markTest } from './flow-test.js'
import {
  FLOW_AGENT_BLOCK,
  FLOW_GMAIL_LABEL_BLOCK,
  FLOW_OUT_PORT,
  FLOW_PASS_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_SUBJECT_FIELD,
  FLOW_TIME_DAY,
  FLOW_WAIT_BLOCK,
  FLOW_WARN_PORT,
} from '../../../constants.js'

describe('flow-test', () => {
  it('marks the blocks the test went through and the ports it left by', () => {
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { [FLOW_SUBJECT_FIELD]: 'Damaged' } },
      { blockId: 'b', port: FLOW_WARN_PORT, values: { verdict: 'Too vague' } },
      { blockId: 'b', port: FLOW_PASS_PORT, values: { verdict: 'Fine' } },
      { blockId: 'c', error: 'Slack said no.' },
    ]

    const marks = markTest({
      run: { status: FLOW_RUN_WAITING, steps },
      ask: { id: 21, blockId: 'q', title: 'You say yes' },
    })

    expect(marks.blocks).toEqual({ a: FLOW_RUN_DONE, b: FLOW_RUN_DONE, c: FLOW_RUN_FAILED, q: FLOW_RUN_WAITING })
    expect([...marks.ports]).toEqual([`a:${FLOW_OUT_PORT}`, `b:${FLOW_WARN_PORT}`, `b:${FLOW_PASS_PORT}`])
    expect(markTest(null)).toBeNull()
    expect(markTest({ run: { status: FLOW_RUN_RUNNING, steps: null }, ask: null })).toEqual({
      blocks: {},
      ports: new Set(),
    })
  })

  it('finds the last thing a block gave in the test', () => {
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { [FLOW_SUBJECT_FIELD]: 'Damaged' } },
      { blockId: 'b', port: FLOW_WARN_PORT, values: { verdict: 'Too vague' } },
      { blockId: 'b', port: FLOW_PASS_PORT, values: { verdict: 'Fine' } },
      { blockId: 'c', error: 'Slack said no.' },
    ]
    const test = { run: { steps }, ask: null }

    expect(lastStepOf(test, 'b')).toEqual({ blockId: 'b', port: FLOW_PASS_PORT, values: { verdict: 'Fine' } })
    expect(lastStepOf(test, 'z')).toBeNull()
    expect(lastStepOf(null, 'b')).toBeNull()
  })

  it('shows what a block gave, what it would have sent, or why it failed', () => {
    expect(
      describeTestStep({ blockId: 'b', port: FLOW_PASS_PORT, values: { verdict: 'Fine' } }, { type: FLOW_AGENT_BLOCK })
    ).toBe('verdict: Fine')
    expect(
      describeTestStep(
        { blockId: 's', port: FLOW_OUT_PORT, values: { text: 'Urgent' } },
        { type: FLOW_SLACK_MESSAGE_BLOCK }
      )
    ).toBe('Not sent, this is a test.\n\nUrgent')
    expect(
      describeTestStep(
        { blockId: 'l', port: FLOW_OUT_PORT, values: { text: 'Puts “Question”.' } },
        { type: FLOW_GMAIL_LABEL_BLOCK }
      )
    ).toBe('Not sent, this is a test.\n\nPuts “Question”.')
    expect(describeTestStep({ blockId: 'c', error: 'Slack said no.' }, { type: FLOW_SLACK_MESSAGE_BLOCK })).toBe(
      'Failed: Slack said no.'
    )
    expect(
      describeTestStep(
        { blockId: 'w', port: FLOW_OUT_PORT, values: {} },
        { type: FLOW_WAIT_BLOCK, values: { time: FLOW_TIME_DAY } }
      )
    ).toBe('A test doesn’t wait. For real: 1 day.')
  })

  it('says where the test is', () => {
    expect(describeTest(null)).toBe('A test uses sample data and sends nothing.')
    expect(describeTest({ run: { status: FLOW_RUN_RUNNING }, ask: null })).toBe('Testing…')
    expect(
      describeTest({ run: { status: FLOW_RUN_WAITING }, ask: { id: 21, blockId: 'q', title: 'You say yes' } })
    ).toBe('Waiting at “You say yes”. Answer on the right to go on.')
    expect(describeTest({ run: { status: FLOW_RUN_DONE }, ask: null })).toBe(
      'The test reached the end. Pick a block to see what it gave.'
    )
    expect(describeTest({ run: { status: FLOW_RUN_STOPPED, error: 'You stopped the test.' }, ask: null })).toBe(
      'Stopped: You stopped the test.'
    )
  })
})

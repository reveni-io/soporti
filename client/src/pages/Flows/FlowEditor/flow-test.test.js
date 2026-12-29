import { describe, it, expect } from 'vitest'
import { describeTest, describeTestStep, lastStepOf, markTest } from './flow-test.js'

const STEPS = [
  { blockId: 'a', port: 'out', values: { subject: 'Damaged' } },
  { blockId: 'b', port: 'warn', values: { verdict: 'Too vague' } },
  { blockId: 'b', port: 'pass', values: { verdict: 'Fine' } },
  { blockId: 'c', error: 'Slack said no.' },
]
const ASK = { id: 21, blockId: 'q', title: 'You say yes' }

describe('flow-test', () => {
  it('marks the blocks the test went through and the ports it left by', () => {
    const marks = markTest({ run: { status: 'waiting', steps: STEPS }, ask: ASK })

    expect(marks.blocks).toEqual({ a: 'done', b: 'done', c: 'failed', q: 'waiting' })
    expect([...marks.ports]).toEqual(['a:out', 'b:warn', 'b:pass'])
    expect(markTest(null)).toBeNull()
    expect(markTest({ run: { status: 'running', steps: null }, ask: null })).toEqual({ blocks: {}, ports: new Set() })
  })

  it('finds the last thing a block gave in the test', () => {
    const test = { run: { steps: STEPS }, ask: null }

    expect(lastStepOf(test, 'b')).toEqual(STEPS[2])
    expect(lastStepOf(test, 'z')).toBeNull()
    expect(lastStepOf(null, 'b')).toBeNull()
  })

  it('shows what a block gave, what it would have sent, or why it failed', () => {
    expect(describeTestStep(STEPS[2], { type: 'agent' })).toBe('verdict: Fine')
    expect(describeTestStep({ blockId: 's', port: 'out', values: { text: 'Urgent' } }, { type: 'slack_message' })).toBe(
      'Not sent, this is a test.\n\nUrgent'
    )
    expect(
      describeTestStep({ blockId: 'l', port: 'out', values: { text: 'Puts “Question”.' } }, { type: 'gmail_label' })
    ).toBe('Not sent, this is a test.\n\nPuts “Question”.')
    expect(describeTestStep(STEPS[3], { type: 'slack_message' })).toBe('Failed: Slack said no.')
    expect(describeTestStep({ blockId: 'w', port: 'out', values: {} }, { type: 'wait', values: { time: 'day' } })).toBe(
      'A test doesn’t wait. For real: 1 day.'
    )
  })

  it('says where the test is', () => {
    expect(describeTest(null)).toBe('A test uses sample data and sends nothing.')
    expect(describeTest({ run: { status: 'running' }, ask: null })).toBe('Testing…')
    expect(describeTest({ run: { status: 'waiting' }, ask: ASK })).toBe(
      'Stopped at “You say yes”. Answer on the right to go on.'
    )
    expect(describeTest({ run: { status: 'done' }, ask: null })).toBe(
      'The test reached the end. Pick a block to see what it gave.'
    )
    expect(describeTest({ run: { status: 'stopped', error: 'You stopped the test.' }, ask: null })).toBe(
      'Stopped: You stopped the test.'
    )
  })
})

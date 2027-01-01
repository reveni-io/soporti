import { describe, it, expect } from 'vitest'
import { describeAnswer, describeGuardTries, describeNext } from './ask-text.js'
import { FLOW_AGAIN_PORT, FLOW_YES_PORT } from '../../../constants.js'

describe('describeAnswer', () => {
  it('says what happens after each answer', () => {
    expect(describeAnswer({ port: FLOW_YES_PORT })).toBe('You said yes. The flow goes on through Yes.')
    expect(describeAnswer({ port: FLOW_AGAIN_PORT, note: 'Shorter.' })).toBe(
      'Back with the agent. It writes another draft with your note, and you get a new notice.'
    )
    expect(describeAnswer({ text: 'Within 30 days.' })).toBe('The flow goes on with your answer.')
    expect(describeAnswer({ late: true })).toBe('Nobody answered in time.')
    expect(describeAnswer({ closed: true })).toBe('The run ended before anyone answered.')
    expect(describeAnswer({ stop: true })).toBe(
      'You stopped the run here. Nothing was written, and the run stays in Runs.'
    )
  })
})

describe('describeNext', () => {
  it('names the blocks an answer goes on to, or says the flow ends', () => {
    expect(describeNext([])).toBe('Nothing comes after, so the flow ends here.')
    expect(describeNext(['Reply', 'Tell the team'])).toBe(
      'It goes on to “Reply” and “Tell the team” with what you write.'
    )
  })
})

describe('describeGuardTries', () => {
  it('says on which try a guard passed, and what it warned before', () => {
    expect(describeGuardTries({ passed: true, tries: 1 })).toBe('On the first try.')
    expect(describeGuardTries({ passed: true, tries: 2, warnings: 'Too long.' })).toBe(
      'On try 2. Before, it warned: Too long.'
    )
    expect(describeGuardTries({ passed: false, tries: 3, warnings: 'Promises a refund.' })).toBe(
      'It warns: Promises a refund.'
    )
  })

  it('leaves out what it warned when a person sent the draft back and the guard never warned', () => {
    expect(describeGuardTries({ passed: true, tries: 2, warnings: '' })).toBe('On try 2.')
  })
})

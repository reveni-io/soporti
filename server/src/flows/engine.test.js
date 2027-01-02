import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { MemorySaver, interrupt } from '@langchain/langgraph'
import {
  FLOW_AGAIN_PORT,
  FLOW_AGENT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_MAX_BLOCKS,
  FLOW_MAX_LOOP_TIMES,
  FLOW_NOTES_KEY,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_RUN_FAILED,
  FLOW_RUN_STOPPED,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_SPENT_PORT,
  FLOW_YES_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../constants.js'
import { readFlowSteps, runFlowGraph } from './engine.js'
import { findGoOnStart } from './go-on.js'

const LOOP_CHECKS = 5
const SPENT_LOOP_REASON = '"Does it hold?" used all its tries and nothing comes after.'
const UNANSWERED_REASON = '"Does it hold?" got no answer in time.'
const SHOPIFY_DOWN = 'Shopify is down'
const STEP_MS = 1500
const WAITED_MS = 90_000

function executeWith(isHolding) {
  return vi.fn(async block => {
    if (block.type === FLOW_CONDITION_BLOCK) return { values: {}, port: isHolding ? FLOW_YES_PORT : FLOW_NO_PORT }

    return { values: { done: block.id }, port: FLOW_OUT_PORT }
  })
}

let threads = 0

function run(graph, execute) {
  return runFlowGraph(graph, { execute, checkpointer: new MemorySaver(), threadId: `t${++threads}` })
}

function ranBlocks(result) {
  return result.steps.map(step => step.blockId).join('')
}

describe('runFlowGraph', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('follows the way out each block chooses and hands it what earlier blocks gave back', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
    ]
    const execute = executeWith(true)

    const result = await run({ blocks, lines }, execute)

    expect(ranBlocks(result)).toBe('abcde')
    expect(result.ending).toBeNull()
    expect(execute).toHaveBeenCalledTimes(5)
    expect(execute.mock.calls).toEqual([
      [blocks[0], {}],
      [blocks[1], { ticket: { done: 'a' } }],
      [blocks[2], { ticket: { done: 'a' }, draft: { done: 'b' } }],
      [blocks[3], { ticket: { done: 'a' }, draft: { done: 'b' }, review: { done: 'c' } }],
      [blocks[4], { ticket: { done: 'a' }, draft: { done: 'b' }, review: { done: 'c' }, holds: {} }],
    ])
  })

  it('runs two blocks side by side and the block that joins them once', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'e', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'e', max: null },
    ]

    const result = await run({ blocks, lines }, executeWith(true))

    expect(ranBlocks(result)).toBe('abce')
  })

  it('runs a block that joins two ways of different lengths once, after both arrive', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'e', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
    ]
    const execute = executeWith(true)

    const result = await run({ blocks, lines }, execute)

    expect(ranBlocks(result)).toBe('abcde')
    expect(execute).toHaveBeenCalledTimes(5)
    expect(execute.mock.calls.filter(([block]) => block.id === 'e')).toHaveLength(1)
    expect(execute).toHaveBeenLastCalledWith(blocks[4], expect.objectContaining({ draft: { done: 'b' }, holds: {} }))
  })

  it('runs a join that waits for another join once', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'e', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'f', max: null },
      { from: 'e', port: FLOW_OUT_PORT, to: 'f', max: null },
    ]
    const execute = executeWith(true)

    const result = await run({ blocks, lines }, execute)

    expect(ranBlocks(result)).toBe('abcdef')
    expect(execute).toHaveBeenCalledTimes(6)
    expect(execute.mock.calls).toEqual([
      [blocks[0], {}],
      [blocks[1], { ticket: { done: 'a' } }],
      [blocks[2], { ticket: { done: 'a' } }],
      [blocks[3], { ticket: { done: 'a' } }],
      [blocks[4], { ticket: { done: 'a' }, draft: { done: 'b' }, review: { done: 'c' }, holds: {} }],
      [
        blocks[5],
        { ticket: { done: 'a' }, draft: { done: 'b' }, review: { done: 'c' }, holds: {}, note: { done: 'e' } },
      ],
    ])
  })

  it('does not make a join wait for a way the flow did not take', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'e', max: null },
    ]

    const result = await run({ blocks, lines }, executeWith(true))

    expect(ranBlocks(result)).toBe('ade')
    expect(result.ending).toBeNull()
  })

  it('goes back as many times as the line allows and then takes the way out after the tries', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
      { from: 'd', port: FLOW_SPENT_PORT, to: 'f', max: null },
    ]

    const result = await run({ blocks, lines }, executeWith(false))

    expect(ranBlocks(result)).toBe('abcdbcdbcdf')
    expect(result.steps.filter(step => step.blockId === 'd').map(step => step.port)).toEqual([
      FLOW_NO_PORT,
      FLOW_NO_PORT,
      FLOW_SPENT_PORT,
    ])
    expect(result.ending).toBeNull()
  })

  it('goes on from a failed block with the tries its loops already used', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
    ]
    const earlier = ['a', 'b', 'c', 'd', 'b', 'c', 'd', 'b'].map((blockId, index) => {
      return { blockId, port: blockId === 'd' ? FLOW_NO_PORT : FLOW_OUT_PORT, values: { done: blockId, index } }
    })
    const start = { blockIds: ['c'], steps: earlier, outputs: { ticket: { done: 'a' }, draft: { done: 'b' } } }
    const execute = executeWith(false)

    const result = await runFlowGraph(
      { blocks, lines },
      { execute, checkpointer: new MemorySaver(), threadId: `t${++threads}`, start }
    )

    expect(ranBlocks(result)).toBe('abcdbcdbcd')
    expect(execute).toHaveBeenCalledTimes(2)
    expect(execute.mock.calls.map(([block]) => block.id)).toEqual(['c', 'd'])
    expect(result.ending).toEqual({
      status: FLOW_RUN_STOPPED,
      blockId: 'd',
      reason: SPENT_LOOP_REASON,
    })
  })

  it('stops and says why when the tries run out and nothing comes after', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
    ]

    const result = await run({ blocks, lines }, executeWith(false))

    const ran = ranBlocks(result)

    expect(ran).toBe('abcdbcdbcd')
    expect(result.steps.map(step => Boolean(step.stopped))).toEqual([...Array(ran.length - 1).fill(false), true])
    expect(result.ending).toEqual({
      status: FLOW_RUN_STOPPED,
      blockId: 'd',
      reason: SPENT_LOOP_REASON,
    })
  })

  it('keeps following a line that goes forward from the same way out once the tries run out', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
      { from: 'd', port: FLOW_NO_PORT, to: 'f', max: null },
    ]

    const result = await run({ blocks, lines }, executeWith(false))

    expect(ranBlocks(result)).toBe('abcdbfcdbfcdf')
    expect(result.ending).toBeNull()
  })

  it('stops at a block that fails and keeps what ran before', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
    ]
    const execute = vi.fn(async block => {
      if (block.id === 'c') throw new Error(SHOPIFY_DOWN)

      return { values: {}, port: FLOW_OUT_PORT }
    })

    const result = await run({ blocks, lines }, execute)

    expect(result.steps.at(-1)).toEqual({ blockId: 'c', error: SHOPIFY_DOWN, took: 0 })
    expect(ranBlocks(result)).toBe('abc')
    expect(result.ending).toEqual({
      status: FLOW_RUN_FAILED,
      blockId: 'c',
      reason: `"Try to break it" failed: ${SHOPIFY_DOWN}`,
    })
  })

  it('finishes the largest flow allowed, with loops that go back the most times', async () => {
    const trigger = { id: 'a0', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets' }
    const agents = Array.from({ length: FLOW_MAX_BLOCKS - 1 - LOOP_CHECKS }, (_, index) => {
      return { id: `a${index + 1}`, type: FLOW_AGENT_BLOCK, title: `Agent ${index}` }
    })
    const checks = Array.from({ length: LOOP_CHECKS }, (_, index) => {
      return { id: `c${index}`, type: FLOW_CONDITION_BLOCK, title: `Check ${index}` }
    })
    const chain = [trigger, ...agents, checks[0]]
    const forward = chain
      .slice(1)
      .map((block, index) => ({ from: chain[index].id, port: FLOW_OUT_PORT, to: block.id, max: null }))
    const back = checks.map(check => ({ from: check.id, port: FLOW_NO_PORT, to: 'a1', max: FLOW_MAX_LOOP_TIMES }))
    const spent = checks
      .slice(1)
      .map((check, index) => ({ from: checks[index].id, port: FLOW_SPENT_PORT, to: check.id, max: null }))
    const lines = [...forward, ...back, ...spent]
    const execute = vi.fn(async block => {
      const port = block.type === FLOW_CONDITION_BLOCK ? FLOW_NO_PORT : FLOW_OUT_PORT

      return { values: {}, port }
    })

    const result = await run({ blocks: [trigger, ...agents, ...checks], lines }, execute)

    expect(result.steps.length).toBeGreaterThan(LOOP_CHECKS * FLOW_MAX_LOOP_TIMES * agents.length)
    expect(result.ending).toMatchObject({ status: FLOW_RUN_STOPPED, blockId: checks.at(-1).id })
  })

  it('ends the whole run when one of two ways side by side fails', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'e', max: null },
    ]
    const execute = vi.fn(async block => {
      if (block.id === 'b') throw new Error(SHOPIFY_DOWN)

      return { values: {}, port: FLOW_OUT_PORT }
    })

    const result = await run({ blocks, lines }, execute)

    expect(ranBlocks(result)).toBe('abc')
    expect(execute).toHaveBeenCalledTimes(3)
    expect(execute.mock.calls.map(([block]) => block.id)).toEqual(['a', 'b', 'c'])
    expect(result.ending).toEqual({
      status: FLOW_RUN_FAILED,
      blockId: 'b',
      reason: `"Write the reply" failed: ${SHOPIFY_DOWN}`,
    })
    expect(result.steps.find(step => step.error).pending).toEqual(['e'])
  })

  it('goes on from the block that failed and from what the failure left to run on the other way', async () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
        { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
        { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
        { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
        { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
        { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_OUT_PORT, to: 'f', max: null },
        { from: 'a', port: FLOW_OUT_PORT, to: 'e', max: null },
        { from: 'e', port: FLOW_OUT_PORT, to: 'f', max: null },
      ],
    }
    const failing = vi.fn(async block => {
      if (block.id === 'e') throw new Error('Zendesk is down')

      return { values: { done: block.id }, port: FLOW_OUT_PORT }
    })
    const failed = await run(graph, failing)

    const start = findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps: failed.steps })
    const execute = executeWith(true)

    const result = await runFlowGraph(graph, {
      execute,
      checkpointer: new MemorySaver(),
      threadId: `t${++threads}`,
      start,
    })

    expect(ranBlocks(failed)).toBe('abe')
    expect(start.blockIds).toEqual(['e', 'c'])
    expect(execute).toHaveBeenCalledTimes(3)
    expect(execute.mock.calls.map(([block]) => block.id).sort()).toEqual(['c', 'e', 'f'])
    expect(execute.mock.calls.at(-1)[0].id).toBe('f')
    expect(execute.mock.calls.at(-1)[1]).toMatchObject({
      draft: { done: 'b' },
      review: { done: 'c' },
      note: { done: 'e' },
    })
    expect(result.ending).toBeNull()
  })

  it('keeps going back through a line that still has tries when another one from the same way out ran out', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
      { from: 'd', port: FLOW_NO_PORT, to: 'c', max: 1 },
    ]
    const execute = vi.fn(async block => {
      if (block.type === FLOW_CONDITION_BLOCK) return { values: {}, port: FLOW_NO_PORT }

      return { values: {}, port: FLOW_OUT_PORT }
    })

    const result = await run({ blocks, lines }, execute)

    expect(ranBlocks(result)).toBe('abcdbccdbd')
    expect(result.steps.filter(step => step.blockId === 'b')).toHaveLength(3)
    expect(result.ending).toMatchObject({ status: FLOW_RUN_STOPPED, blockId: 'd' })
  })

  it('takes the way out after the tries only once every line back from that way out has run out', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
      { from: 'd', port: FLOW_NO_PORT, to: 'c', max: 1 },
      { from: 'd', port: FLOW_SPENT_PORT, to: 'f', max: null },
    ]

    let checks = 0
    const execute = vi.fn(async block => {
      if (block.type !== FLOW_CONDITION_BLOCK) return { values: {}, port: FLOW_OUT_PORT }

      checks += 1

      return { values: {}, port: checks > 2 ? FLOW_YES_PORT : FLOW_NO_PORT }
    })

    const result = await run({ blocks, lines }, execute)

    expect(ranBlocks(result)).not.toContain('f')
    expect(ranBlocks(result)).toContain('e')
    expect(result.ending).toBeNull()
  })

  it('waits for the answers to the blocks that ask and goes on with them, keeping what ran and how long it waited', async () => {
    const checkpointer = new MemorySaver()
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
        { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
        { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
        { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
        { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
        { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
        { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
        { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
      ],
    }
    const execute = vi.fn(async block => {
      if (block.id === 'c') {
        return {
          values: { said: interrupt({ blockId: 'c', text: 'Is it right?' }) },
          port: FLOW_OUT_PORT,
          waited: WAITED_MS,
        }
      }
      if (block.type === FLOW_CONDITION_BLOCK) return { values: {}, port: FLOW_YES_PORT }

      return { values: {}, port: FLOW_OUT_PORT }
    })

    const paused = await runFlowGraph(graph, { execute, checkpointer, threadId: 'asks' })

    const answers = { [paused.asks[0].interruptId]: 'yes' }

    const result = await runFlowGraph(graph, { execute, checkpointer, threadId: 'asks', answers })

    expect(paused.asks).toEqual([{ blockId: 'c', text: 'Is it right?', interruptId: expect.any(String) }])
    expect(ranBlocks(paused)).toBe('ab')
    expect(ranBlocks(result)).toBe('abcde')
    expect(result.steps[2]).toEqual({
      blockId: 'c',
      port: FLOW_OUT_PORT,
      values: { said: 'yes' },
      took: 0,
      waited: WAITED_MS,
    })
    expect(result.asks).toEqual([])
  })

  it('keeps on the step that an agent ran out of turns', async () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
        { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
        { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
        { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
        { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
        { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
        { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
        { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
      ],
    }
    const execute = vi.fn(async block => {
      if (block.id === 'b') return { values: { urgency: 'low' }, port: FLOW_OUT_PORT, wrappedUp: true }
      if (block.type === FLOW_CONDITION_BLOCK) return { values: {}, port: FLOW_YES_PORT }

      return { values: {}, port: FLOW_OUT_PORT }
    })

    const result = await runFlowGraph(graph, { execute, checkpointer: new MemorySaver(), threadId: 'turns' })

    expect(result.steps[1]).toEqual({
      blockId: 'b',
      port: FLOW_OUT_PORT,
      values: { urgency: 'low' },
      took: 0,
      wrappedUp: true,
    })
    expect(result.steps[0].wrappedUp).toBeUndefined()
  })

  it('goes on from where it was saved when it runs again without answers', async () => {
    const checkpointer = new MemorySaver()
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
        { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
        { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
        { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
        { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
        { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
        { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
        { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
      ],
    }
    const execute = vi.fn(async block => {
      if (block.id === 'c') interrupt({ blockId: 'c' })

      return { values: {}, port: FLOW_OUT_PORT }
    })

    await runFlowGraph(graph, { execute, checkpointer, threadId: 'again' })

    const result = await runFlowGraph(graph, { execute, checkpointer, threadId: 'again' })

    expect(result.asks).toHaveLength(1)
    expect(execute).toHaveBeenCalledTimes(4)
    expect(execute.mock.calls.map(([block]) => block.id).join('')).toBe('abcc')
  })

  it('flags the block that stopped the run, not a block of another line that ended after it', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 'f', max: null },
    ]
    const execute = vi.fn(async block => {
      if (block.id === 'b') return { values: {}, stop: UNANSWERED_REASON }

      return { values: { done: block.id }, port: FLOW_OUT_PORT }
    })

    const result = await run({ blocks, lines }, execute)

    expect(result.steps.map(({ blockId, stopped }) => ({ blockId, stopped }))).toEqual([
      { blockId: 'a', stopped: undefined },
      { blockId: 'b', stopped: true },
      { blockId: 'f', stopped: undefined },
    ])
    expect(result.ending).toEqual({ status: FLOW_RUN_STOPPED, blockId: 'b', reason: UNANSWERED_REASON })
  })

  it('stops where a block says so and passes on what blocks change in earlier ones', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
    ]
    const execute = vi.fn(async (block, outputs) => {
      if (block.id === 'b') return { values: { reply: 'Hi' }, port: FLOW_OUT_PORT }
      if (block.id === 'c') return { values: {}, port: FLOW_OUT_PORT, updates: { draft: { reply: 'Hello' } } }
      if (block.id === 'd') return { values: { seen: outputs.draft.reply }, stop: UNANSWERED_REASON }

      return { values: {}, port: FLOW_OUT_PORT }
    })

    const result = await run({ blocks, lines }, execute)

    expect(ranBlocks(result)).toBe('abcd')
    expect(result.steps.at(-1)).toEqual({ blockId: 'd', values: { seen: 'Hello' }, took: 0, stopped: true })
    expect(result.ending).toEqual({
      status: FLOW_RUN_STOPPED,
      blockId: 'd',
      reason: UNANSWERED_REASON,
    })
  })

  it('goes back to the block a result names and on from there, keeping what it changed', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
    ]
    let hasSentBack = false
    const execute = vi.fn(async (block, outputs) => {
      if (block.id === 'e' && !hasSentBack) {
        hasSentBack = true
        return { values: { text: 'Hi' }, goTo: 'b', updates: { [FLOW_NOTES_KEY]: { draft: 'Shorter.' } } }
      }
      if (block.id === 'b') return { values: { note: outputs[FLOW_NOTES_KEY]?.draft ?? '' }, port: FLOW_OUT_PORT }
      if (block.type === FLOW_CONDITION_BLOCK) return { values: {}, port: FLOW_YES_PORT }

      return { values: {}, port: FLOW_OUT_PORT }
    })

    const result = await run({ blocks, lines }, execute)

    expect(ranBlocks(result)).toBe('abcdebcde')
    expect(result.steps[4]).toEqual({ blockId: 'e', port: FLOW_AGAIN_PORT, values: { text: 'Hi' }, took: 0 })
    expect(result.steps[5]).toEqual({ blockId: 'b', port: FLOW_OUT_PORT, values: { note: 'Shorter.' }, took: 0 })
    expect(result.ending).toBeNull()
  })

  it('starts at the block it is told, with what earlier blocks gave, and says how long each block took', async () => {
    const blocks = [
      { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
      { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds' },
      { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      { id: 'f', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack' },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_YES_PORT, to: 'e', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
    ]
    const earlier = [{ blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } }]
    const execute = vi.fn(async (block, outputs) => {
      if (block.id === 'e') vi.setSystemTime(Date.now() + STEP_MS)
      if (block.type === FLOW_CONDITION_BLOCK) return { values: {}, port: FLOW_YES_PORT }

      return { values: { seen: outputs.ticket.id }, port: FLOW_OUT_PORT, got: `Read ${outputs.ticket.id}` }
    })
    const start = { blockIds: ['c'], outputs: { ticket: { id: '7' } }, steps: earlier }

    const result = await runFlowGraph(
      { blocks, lines },
      { execute, checkpointer: new MemorySaver(), threadId: `t${++threads}`, start }
    )

    expect(ranBlocks(result)).toBe('acde')
    expect(execute).toHaveBeenCalledTimes(3)
    expect(execute.mock.calls).toEqual([
      [blocks[2], { ticket: { id: '7' } }],
      [blocks[3], { ticket: { id: '7' }, review: { seen: '7' } }],
      [blocks[4], { ticket: { id: '7' }, review: { seen: '7' }, holds: {} }],
    ])
    expect(result.steps[1]).toEqual({
      blockId: 'c',
      port: FLOW_OUT_PORT,
      values: { seen: '7' },
      got: 'Read 7',
      took: 0,
    })
    expect(result.steps.at(-1).took).toBe(STEP_MS)
  })
})

describe('readFlowSteps', () => {
  it('reads back the steps a run has saved so far, and none for a run that never ran', async () => {
    const checkpointer = new MemorySaver()
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
        { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
        { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c', max: null },
      ],
    }
    const execute = vi.fn(async block => {
      if (block.id === 'c') return { values: { said: interrupt({ blockId: 'c' }) }, port: FLOW_OUT_PORT }

      return { values: { reply: 'Hi' }, port: FLOW_OUT_PORT }
    })

    const paused = await runFlowGraph(graph, { execute, checkpointer, threadId: 'saved' })

    expect(paused.steps.map(step => step.blockId)).toEqual(['a', 'b'])
    expect(await readFlowSteps(graph, { checkpointer, threadId: 'saved' })).toEqual(paused.steps)
    expect(await readFlowSteps(graph, { checkpointer, threadId: 'never-ran' })).toBeUndefined()
  })

  it('reads back a failed run with the blocks its failure left to run, as the run itself reports them', async () => {
    const checkpointer = new MemorySaver()
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, title: 'New tickets', ref: 'ticket' },
        { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft' },
        { id: 'c', type: FLOW_AGENT_BLOCK, title: 'Try to break it', ref: 'review' },
        { id: 'e', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Leave the reply', ref: 'note' },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'a', port: FLOW_OUT_PORT, to: 'c', max: null },
        { from: 'c', port: FLOW_OUT_PORT, to: 'e', max: null },
      ],
    }
    const execute = vi.fn(async block => {
      if (block.id === 'b') throw new Error(SHOPIFY_DOWN)

      return { values: {}, port: FLOW_OUT_PORT }
    })

    const failed = await runFlowGraph(graph, { execute, checkpointer, threadId: 'failed' })
    const steps = await readFlowSteps(graph, { checkpointer, threadId: 'failed' })

    expect(steps.find(step => step.error).pending).toEqual(['e'])
    expect(steps).toEqual(failed.steps)
  })
})

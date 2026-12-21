import { describe, it, expect, vi } from 'vitest'
import { runFlowGraph } from './engine.js'

const BLOCKS = [
  { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket' },
  { id: 'b', type: 'agent', title: 'Write the reply', ref: 'draft' },
  { id: 'c', type: 'agent', title: 'Try to break it', ref: 'review' },
  { id: 'd', type: 'condition', title: 'Does it hold?', ref: 'holds' },
  { id: 'e', type: 'zendesk_note', title: 'Leave the reply', ref: 'note' },
  { id: 'f', type: 'slack_message', title: 'Tell the team', ref: 'slack' },
]
const LINES = [
  { from: 'a', port: 'out', to: 'b', max: null },
  { from: 'b', port: 'out', to: 'c', max: null },
  { from: 'c', port: 'out', to: 'd', max: null },
  { from: 'd', port: 'yes', to: 'e', max: null },
  { from: 'd', port: 'no', to: 'b', max: 2 },
]
const SPENT_LINE = { from: 'd', port: 'spent', to: 'f', max: null }

function executeWith(holds) {
  return vi.fn(async block => {
    if (block.type === 'condition') return { values: {}, port: holds ? 'yes' : 'no' }

    return { values: { done: block.id }, port: 'out' }
  })
}

function ranBlocks(result) {
  return result.steps.map(step => step.blockId).join('')
}

describe('runFlowGraph', () => {
  it('follows the way out each block chooses and hands it what earlier blocks gave back', async () => {
    const execute = executeWith(true)

    const result = await runFlowGraph({ blocks: BLOCKS, lines: LINES }, execute)

    expect(ranBlocks(result)).toBe('abcde')
    expect(result.ending).toBeNull()
    expect(execute).toHaveBeenLastCalledWith(BLOCKS[4], {
      ticket: { done: 'a' },
      draft: { done: 'b' },
      review: { done: 'c' },
      holds: {},
    })
  })

  it('runs two blocks side by side and the block that joins them once', async () => {
    const lines = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'a', port: 'out', to: 'c', max: null },
      { from: 'b', port: 'out', to: 'e', max: null },
      { from: 'c', port: 'out', to: 'e', max: null },
    ]

    const result = await runFlowGraph({ blocks: BLOCKS, lines }, executeWith(true))

    expect(ranBlocks(result)).toBe('abce')
  })

  it('goes back as many times as the line allows and then takes the way out after the tries', async () => {
    const result = await runFlowGraph({ blocks: BLOCKS, lines: [...LINES, SPENT_LINE] }, executeWith(false))

    expect(ranBlocks(result)).toBe('abcdbcdbcdf')
    expect(result.ending).toBeNull()
  })

  it('stops and says why when the tries run out and nothing comes after', async () => {
    const result = await runFlowGraph({ blocks: BLOCKS, lines: LINES }, executeWith(false))

    expect(ranBlocks(result)).toBe('abcdbcdbcd')
    expect(result.ending).toEqual({
      status: 'stopped',
      blockId: 'd',
      reason: '"Does it hold?" used all its tries and nothing comes after.',
    })
  })

  it('stops at a block that fails and keeps what ran before', async () => {
    const execute = vi.fn(async block => {
      if (block.id === 'c') throw new Error('Shopify is down')

      return { values: {}, port: 'out' }
    })

    const result = await runFlowGraph({ blocks: BLOCKS, lines: LINES }, execute)

    expect(result.steps.at(-1)).toEqual({ blockId: 'c', error: 'Shopify is down' })
    expect(ranBlocks(result)).toBe('abc')
    expect(result.ending).toEqual({
      status: 'failed',
      blockId: 'c',
      reason: '"Try to break it" failed: Shopify is down',
    })
  })
})

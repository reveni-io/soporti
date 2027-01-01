import { describe, it, expect } from 'vitest'
import { findGoOnStart } from './go-on.js'

const GRAPH = {
  blocks: [
    { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
    { id: 'b', type: 'agent', ref: 'draft', values: {} },
    { id: 'q', type: 'approval', ref: 'yes', values: { text: '@draft.reply' } },
    { id: 's', type: 'slack_message', ref: 'slack', values: {} },
  ],
  lines: [
    { from: 'a', port: 'out', to: 'b', max: null },
    { from: 'b', port: 'out', to: 'q', max: null },
    { from: 'q', port: 'yes', to: 's', max: null },
  ],
}

const STEPS = [
  { blockId: 'a', port: 'out', values: { id: '7' } },
  { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
  { blockId: 'q', port: 'yes', values: { text: 'Hello there' } },
  { blockId: 's', error: 'not_in_channel' },
]

describe('findGoOnStart', () => {
  it('starts at the block that failed with what the blocks before it gave, edits included', () => {
    expect(findGoOnStart(GRAPH, { status: 'failed', steps: STEPS })).toEqual({
      blockIds: ['s'],
      steps: STEPS.slice(0, -1),
      outputs: {
        ticket: { id: '7' },
        draft: { reply: 'Hello there', tone: 'warm' },
        yes: { text: 'Hello there' },
      },
    })
  })

  it('leaves a field no agent or bot wrote as it was, even when an approval showed it whole', () => {
    const graph = {
      ...GRAPH,
      blocks: GRAPH.blocks.map(block => (block.id === 'q' ? { ...block, values: { text: '@ticket.id' } } : block)),
    }
    const steps = [STEPS[0], { blockId: 'q', port: 'yes', values: { text: '9' } }, STEPS[3]]

    expect(findGoOnStart(graph, { status: 'failed', steps }).outputs).toEqual({
      ticket: { id: '7' },
      yes: { text: '9' },
    })
  })

  it('does not go on from a block that only took the id of the one that failed, after that one was removed', () => {
    const replaced = GRAPH.blocks.map(block => (block.id === 's' ? { ...block, type: 'zendesk_note' } : block))

    expect(findGoOnStart({ ...GRAPH, blocks: replaced }, { status: 'failed', steps: STEPS, graph: GRAPH })).toBeNull()
    expect(findGoOnStart(GRAPH, { status: 'failed', steps: STEPS, graph: GRAPH })).toMatchObject({ blockIds: ['s'] })
  })

  it('keeps what an earlier block gave under the name it ran with, edits included, after that block was removed or another took its id', () => {
    const removed = { ...GRAPH, blocks: GRAPH.blocks.filter(block => block.id !== 'b') }
    const replaced = {
      ...GRAPH,
      blocks: GRAPH.blocks.map(block => (block.id === 'b' ? { ...block, type: 'slack_message', ref: 'note' } : block)),
    }
    const given = { ticket: { id: '7' }, draft: { reply: 'Hello there', tone: 'warm' }, yes: { text: 'Hello there' } }

    expect(findGoOnStart(removed, { status: 'failed', steps: STEPS, graph: GRAPH }).outputs).toEqual(given)
    expect(findGoOnStart(replaced, { status: 'failed', steps: STEPS, graph: GRAPH }).outputs).toEqual(given)
  })

  it('applies an edit only where the approval of the run showed an agent field, under the name that agent has now', () => {
    const fixedText = {
      ...GRAPH,
      blocks: GRAPH.blocks.map(block => (block.id === 'q' ? { ...block, values: { text: 'Please confirm' } } : block)),
    }
    const shownFixed = [STEPS[0], STEPS[1], { blockId: 'q', port: 'yes', values: { text: 'Please confirm' } }, STEPS[3]]
    const renamed = {
      ...GRAPH,
      blocks: GRAPH.blocks.map(block => {
        if (block.id === 'b') return { ...block, ref: 'answer' }
        if (block.id === 'q') return { ...block, values: { text: '@answer.reply' } }

        return block
      }),
    }

    expect(findGoOnStart(GRAPH, { status: 'failed', steps: shownFixed, graph: fixedText }).outputs).toMatchObject({
      draft: { reply: 'Hi', tone: 'warm' },
    })
    expect(findGoOnStart(renamed, { status: 'failed', steps: STEPS, graph: GRAPH }).outputs).toMatchObject({
      answer: { reply: 'Hello there', tone: 'warm' },
    })
    expect(
      findGoOnStart(
        { ...renamed, blocks: renamed.blocks.filter(block => block.id !== 'q') },
        { status: 'failed', steps: STEPS, graph: GRAPH }
      ).outputs
    ).toMatchObject({ answer: { reply: 'Hello there', tone: 'warm' }, yes: { text: 'Hello there' } })
  })

  it('also starts the blocks the failure left to run that are still in the flow, wherever its step was saved', () => {
    const steps = [STEPS[0], { blockId: 's', error: 'not_in_channel', pending: ['q', 'gone'] }, STEPS[1]]

    expect(findGoOnStart(GRAPH, { status: 'failed', steps })).toEqual({
      blockIds: ['s', 'q'],
      steps: [STEPS[0], STEPS[1]],
      outputs: { ticket: { id: '7' }, draft: { reply: 'Hi', tone: 'warm' } },
    })
  })

  it('starts again every block that failed side by side, with the blocks the failure left to run', () => {
    const graph = {
      blocks: [...GRAPH.blocks, { id: 'n', type: 'zendesk_note', ref: 'note', values: {} }],
      lines: [...GRAPH.lines, { from: 'b', port: 'out', to: 'n', max: null }],
    }
    const steps = [
      STEPS[0],
      STEPS[1],
      { blockId: 'n', error: 'Zendesk is down.', pending: ['q'] },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps })).toEqual({
      blockIds: ['n', 's', 'q'],
      steps: [STEPS[0], STEPS[1]],
      outputs: { ticket: { id: '7' }, draft: { reply: 'Hi', tone: 'warm' } },
    })
  })

  it('goes on from the blocks that failed and are still in the flow, when another one was deleted', () => {
    const steps = [STEPS[0], { blockId: 'gone', error: 'Zendesk is down.' }, STEPS[3]]

    expect(findGoOnStart(GRAPH, { status: 'failed', steps })).toEqual({
      blockIds: ['s'],
      steps: [STEPS[0]],
      outputs: { ticket: { id: '7' } },
    })
  })

  it('finds nothing to go on from unless a block failed and is still in the flow', () => {
    expect(findGoOnStart(GRAPH, { status: 'stopped', steps: STEPS })).toBeNull()
    expect(findGoOnStart(GRAPH, { status: 'failed', steps: null })).toBeNull()
    expect(findGoOnStart(GRAPH, { status: 'failed', steps: [{ blockId: 'gone', error: 'x' }] })).toBeNull()
  })

  it('keeps the note of a draft that was sent back, for the agent that writes it again', () => {
    const steps = [
      STEPS[0],
      STEPS[1],
      { blockId: 'q', port: 'again', values: { text: 'Hello there', note: 'Say sorry first.' } },
      { blockId: 'b', error: 'Model is down' },
    ]

    expect(findGoOnStart(GRAPH, { status: 'failed', steps }).outputs).toEqual({
      ticket: { id: '7' },
      draft: { reply: 'Hello there', tone: 'warm' },
      yes: { text: 'Hello there', note: 'Say sorry first.' },
      _notes: { draft: 'Say sorry first.' },
    })
  })

  it('keeps the note for every try of the agent until the person answers its new draft', () => {
    const guard = { id: 'g', type: 'guard', ref: 'check', values: { text: '@draft.reply' } }
    const graph = {
      blocks: [...GRAPH.blocks, guard],
      lines: [
        GRAPH.lines[0],
        { from: 'b', port: 'out', to: 'g', max: null },
        { from: 'g', port: 'pass', to: 'q', max: null },
        { from: 'g', port: 'warn', to: 'b', max: 2 },
        GRAPH.lines[2],
      ],
    }
    const steps = [
      STEPS[0],
      STEPS[1],
      { blockId: 'q', port: 'again', values: { text: 'Hi', note: 'Say sorry first.' } },
      { blockId: 'b', port: 'out', values: { reply: 'Sorry, hi', tone: 'warm' } },
      { blockId: 'g', port: 'warn', values: { warnings: 'Too short.' } },
      { blockId: 'b', error: 'Model is down' },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps }).outputs._notes).toEqual({ draft: 'Say sorry first.' })
  })

  it('drops the note once the person answered the draft written with it', () => {
    const steps = [
      STEPS[0],
      STEPS[1],
      { blockId: 'q', port: 'again', values: { text: 'Hi', note: 'Say sorry first.' } },
      { blockId: 'b', port: 'out', values: { reply: 'Sorry, hi', tone: 'warm' } },
      { blockId: 'q', port: 'yes', values: { text: 'Sorry, hi' } },
      STEPS[3],
    ]

    expect(findGoOnStart(GRAPH, { status: 'failed', steps }).outputs).toEqual({
      ticket: { id: '7' },
      draft: { reply: 'Sorry, hi', tone: 'warm' },
      yes: { text: 'Sorry, hi' },
      _notes: {},
    })
  })

  it('skips steps of blocks that are gone and approvals whose field was never given', () => {
    const steps = [{ blockId: 'gone', values: {} }, { blockId: 'q', port: 'no', values: { text: 'No' } }, STEPS[3]]

    expect(findGoOnStart(GRAPH, { status: 'failed', steps }).outputs).toEqual({ yes: { text: 'No' } })
  })
})

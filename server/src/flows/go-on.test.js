import { describe, it, expect } from 'vitest'
import { findGoOnStart } from './go-on.js'

describe('findGoOnStart', () => {
  it('starts at the block that failed with what the blocks before it gave, edits included', () => {
    const graph = {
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
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: 'yes', values: { text: 'Hello there' } },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps })).toEqual({
      blockIds: ['s'],
      steps: [
        { blockId: 'a', port: 'out', values: { id: '7' } },
        { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
        { blockId: 'q', port: 'yes', values: { text: 'Hello there' } },
      ],
      outputs: {
        ticket: { id: '7' },
        draft: { reply: 'Hello there', tone: 'warm' },
        yes: { text: 'Hello there' },
      },
    })
  })

  it('leaves a field no agent or bot wrote as it was, even when an approval showed it whole', () => {
    const graph = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
        { id: 'b', type: 'agent', ref: 'draft', values: {} },
        { id: 'q', type: 'approval', ref: 'yes', values: { text: '@ticket.id' } },
        { id: 's', type: 'slack_message', ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'q', max: null },
        { from: 'q', port: 'yes', to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'q', port: 'yes', values: { text: '9' } },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps }).outputs).toEqual({
      ticket: { id: '7' },
      yes: { text: '9' },
    })
  })

  it('does not go on from a block that only took the id of the one that failed, after that one was removed', () => {
    const graph = {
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
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: 'yes', values: { text: 'Hello there' } },
      { blockId: 's', error: 'not_in_channel' },
    ]
    const replaced = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
        { id: 'b', type: 'agent', ref: 'draft', values: {} },
        { id: 'q', type: 'approval', ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: 'zendesk_note', ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'q', max: null },
        { from: 'q', port: 'yes', to: 's', max: null },
      ],
    }

    expect(findGoOnStart(replaced, { status: 'failed', steps, graph })).toBeNull()
    expect(findGoOnStart(graph, { status: 'failed', steps, graph })).toMatchObject({ blockIds: ['s'] })
  })

  it('keeps what an earlier block gave under the name it ran with, edits included, after that block was removed or another took its id', () => {
    const graph = {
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
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: 'yes', values: { text: 'Hello there' } },
      { blockId: 's', error: 'not_in_channel' },
    ]
    const removed = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
        { id: 'q', type: 'approval', ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: 'slack_message', ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'q', max: null },
        { from: 'q', port: 'yes', to: 's', max: null },
      ],
    }
    const replaced = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
        { id: 'b', type: 'slack_message', ref: 'note', values: {} },
        { id: 'q', type: 'approval', ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: 'slack_message', ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'q', max: null },
        { from: 'q', port: 'yes', to: 's', max: null },
      ],
    }
    const given = { ticket: { id: '7' }, draft: { reply: 'Hello there', tone: 'warm' }, yes: { text: 'Hello there' } }

    expect(findGoOnStart(removed, { status: 'failed', steps, graph }).outputs).toEqual(given)
    expect(findGoOnStart(replaced, { status: 'failed', steps, graph }).outputs).toEqual(given)
  })

  it('applies an edit only where the approval of the run showed an agent field, under the name that agent has now', () => {
    const graph = {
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
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: 'yes', values: { text: 'Hello there' } },
      { blockId: 's', error: 'not_in_channel' },
    ]
    const fixedText = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
        { id: 'b', type: 'agent', ref: 'draft', values: {} },
        { id: 'q', type: 'approval', ref: 'yes', values: { text: 'Please confirm' } },
        { id: 's', type: 'slack_message', ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'q', max: null },
        { from: 'q', port: 'yes', to: 's', max: null },
      ],
    }
    const shownFixed = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: 'yes', values: { text: 'Please confirm' } },
      { blockId: 's', error: 'not_in_channel' },
    ]
    const renamed = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
        { id: 'b', type: 'agent', ref: 'answer', values: {} },
        { id: 'q', type: 'approval', ref: 'yes', values: { text: '@answer.reply' } },
        { id: 's', type: 'slack_message', ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'q', max: null },
        { from: 'q', port: 'yes', to: 's', max: null },
      ],
    }

    expect(findGoOnStart(graph, { status: 'failed', steps: shownFixed, graph: fixedText }).outputs).toMatchObject({
      draft: { reply: 'Hi', tone: 'warm' },
    })
    expect(findGoOnStart(renamed, { status: 'failed', steps, graph }).outputs).toMatchObject({
      answer: { reply: 'Hello there', tone: 'warm' },
    })
    expect(
      findGoOnStart(
        { ...renamed, blocks: renamed.blocks.filter(block => block.id !== 'q') },
        { status: 'failed', steps, graph }
      ).outputs
    ).toMatchObject({ answer: { reply: 'Hello there', tone: 'warm' }, yes: { text: 'Hello there' } })
  })

  it('also starts the blocks the failure left to run that are still in the flow, wherever its step was saved', () => {
    const graph = {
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
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 's', error: 'not_in_channel', pending: ['q', 'gone'] },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps })).toEqual({
      blockIds: ['s', 'q'],
      steps: [
        { blockId: 'a', port: 'out', values: { id: '7' } },
        { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      ],
      outputs: { ticket: { id: '7' }, draft: { reply: 'Hi', tone: 'warm' } },
    })
  })

  it('starts again every block that failed side by side, with the blocks the failure left to run', () => {
    const graph = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
        { id: 'b', type: 'agent', ref: 'draft', values: {} },
        { id: 'q', type: 'approval', ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: 'slack_message', ref: 'slack', values: {} },
        { id: 'n', type: 'zendesk_note', ref: 'note', values: {} },
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'q', max: null },
        { from: 'q', port: 'yes', to: 's', max: null },
        { from: 'b', port: 'out', to: 'n', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'n', error: 'Zendesk is down.', pending: ['q'] },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps })).toEqual({
      blockIds: ['n', 's', 'q'],
      steps: [
        { blockId: 'a', port: 'out', values: { id: '7' } },
        { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      ],
      outputs: { ticket: { id: '7' }, draft: { reply: 'Hi', tone: 'warm' } },
    })
  })

  it('goes on from the blocks that failed and are still in the flow, when another one was deleted', () => {
    const graph = {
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
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'gone', error: 'Zendesk is down.' },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps })).toEqual({
      blockIds: ['s'],
      steps: [{ blockId: 'a', port: 'out', values: { id: '7' } }],
      outputs: { ticket: { id: '7' } },
    })
  })

  it('finds nothing to go on from unless a block failed and is still in the flow', () => {
    const graph = {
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
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: 'yes', values: { text: 'Hello there' } },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: 'stopped', steps })).toBeNull()
    expect(findGoOnStart(graph, { status: 'failed', steps: null })).toBeNull()
    expect(findGoOnStart(graph, { status: 'failed', steps: [{ blockId: 'gone', error: 'x' }] })).toBeNull()
  })

  it('keeps the note of a draft that was sent back, for the agent that writes it again', () => {
    const graph = {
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
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: 'again', values: { text: 'Hello there', note: 'Say sorry first.' } },
      { blockId: 'b', error: 'Model is down' },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps }).outputs).toEqual({
      ticket: { id: '7' },
      draft: { reply: 'Hello there', tone: 'warm' },
      yes: { text: 'Hello there', note: 'Say sorry first.' },
      _notes: { draft: 'Say sorry first.' },
    })
  })

  it('keeps the note for every try of the agent until the person answers its new draft', () => {
    const guard = { id: 'g', type: 'guard', ref: 'check', values: { text: '@draft.reply' } }
    const graph = {
      blocks: [
        { id: 'a', type: 'zendesk_tickets', ref: 'ticket', values: {} },
        { id: 'b', type: 'agent', ref: 'draft', values: {} },
        { id: 'q', type: 'approval', ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: 'slack_message', ref: 'slack', values: {} },
        guard,
      ],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'b', port: 'out', to: 'g', max: null },
        { from: 'g', port: 'pass', to: 'q', max: null },
        { from: 'g', port: 'warn', to: 'b', max: 2 },
        { from: 'q', port: 'yes', to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: 'again', values: { text: 'Hi', note: 'Say sorry first.' } },
      { blockId: 'b', port: 'out', values: { reply: 'Sorry, hi', tone: 'warm' } },
      { blockId: 'g', port: 'warn', values: { warnings: 'Too short.' } },
      { blockId: 'b', error: 'Model is down' },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps }).outputs._notes).toEqual({ draft: 'Say sorry first.' })
  })

  it('drops the note once the person answered the draft written with it', () => {
    const graph = {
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
    const steps = [
      { blockId: 'a', port: 'out', values: { id: '7' } },
      { blockId: 'b', port: 'out', values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: 'again', values: { text: 'Hi', note: 'Say sorry first.' } },
      { blockId: 'b', port: 'out', values: { reply: 'Sorry, hi', tone: 'warm' } },
      { blockId: 'q', port: 'yes', values: { text: 'Sorry, hi' } },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps }).outputs).toEqual({
      ticket: { id: '7' },
      draft: { reply: 'Sorry, hi', tone: 'warm' },
      yes: { text: 'Sorry, hi' },
      _notes: {},
    })
  })

  it('skips steps of blocks that are gone and approvals whose field was never given', () => {
    const graph = {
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
    const steps = [
      { blockId: 'gone', values: {} },
      { blockId: 'q', port: 'no', values: { text: 'No' } },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: 'failed', steps }).outputs).toEqual({ yes: { text: 'No' } })
  })
})

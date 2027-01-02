import { describe, it, expect } from 'vitest'
import { findGoOnStart } from './go-on.js'
import {
  FLOW_AGAIN_PORT,
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_GUARD_BLOCK,
  FLOW_NOTES_KEY,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_PASS_PORT,
  FLOW_RUN_FAILED,
  FLOW_RUN_STOPPED,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_WARN_PORT,
  FLOW_YES_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../constants.js'

describe('findGoOnStart', () => {
  it('starts at the block that failed with what the blocks before it gave, edits included', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: FLOW_YES_PORT, values: { text: 'Hello there' } },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps })).toEqual({
      blockIds: ['s'],
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
        { blockId: 'q', port: FLOW_YES_PORT, values: { text: 'Hello there' } },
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
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@ticket.id' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'q', port: FLOW_YES_PORT, values: { text: '9' } },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps }).outputs).toEqual({
      ticket: { id: '7' },
      yes: { text: '9' },
    })
  })

  it('does not go on from a block that only took the id of the one that failed, after that one was removed', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: FLOW_YES_PORT, values: { text: 'Hello there' } },
      { blockId: 's', error: 'not_in_channel' },
    ]
    const replaced = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }

    expect(findGoOnStart(replaced, { status: FLOW_RUN_FAILED, steps, graph })).toBeNull()
    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps, graph })).toMatchObject({ blockIds: ['s'] })
  })

  it('keeps what an earlier block gave under the name it ran with, edits included, after that block was removed or another took its id', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: FLOW_YES_PORT, values: { text: 'Hello there' } },
      { blockId: 's', error: 'not_in_channel' },
    ]
    const removed = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const replaced = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'note', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const given = { ticket: { id: '7' }, draft: { reply: 'Hello there', tone: 'warm' }, yes: { text: 'Hello there' } }

    expect(findGoOnStart(removed, { status: FLOW_RUN_FAILED, steps, graph }).outputs).toEqual(given)
    expect(findGoOnStart(replaced, { status: FLOW_RUN_FAILED, steps, graph }).outputs).toEqual(given)
  })

  it('applies an edit only where the approval of the run showed an agent field, under the name that agent has now', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: FLOW_YES_PORT, values: { text: 'Hello there' } },
      { blockId: 's', error: 'not_in_channel' },
    ]
    const fixedText = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: 'Please confirm' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const shownFixed = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: FLOW_YES_PORT, values: { text: 'Please confirm' } },
      { blockId: 's', error: 'not_in_channel' },
    ]
    const renamed = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'answer', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@answer.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }

    expect(
      findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps: shownFixed, graph: fixedText }).outputs
    ).toMatchObject({
      draft: { reply: 'Hi', tone: 'warm' },
    })
    expect(findGoOnStart(renamed, { status: FLOW_RUN_FAILED, steps, graph }).outputs).toMatchObject({
      answer: { reply: 'Hello there', tone: 'warm' },
    })
    expect(
      findGoOnStart(
        { ...renamed, blocks: renamed.blocks.filter(block => block.id !== 'q') },
        { status: FLOW_RUN_FAILED, steps, graph }
      ).outputs
    ).toMatchObject({ answer: { reply: 'Hello there', tone: 'warm' }, yes: { text: 'Hello there' } })
  })

  it('also starts the blocks the failure left to run that are still in the flow, wherever its step was saved', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 's', error: 'not_in_channel', pending: ['q', 'gone'] },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
    ]

    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps })).toEqual({
      blockIds: ['s', 'q'],
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      ],
      outputs: { ticket: { id: '7' }, draft: { reply: 'Hi', tone: 'warm' } },
    })
  })

  it('starts again every block that failed side by side, with the blocks the failure left to run', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
        { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'n', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'n', error: 'Zendesk is down.', pending: ['q'] },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps })).toEqual({
      blockIds: ['n', 's', 'q'],
      steps: [
        { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
        { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      ],
      outputs: { ticket: { id: '7' }, draft: { reply: 'Hi', tone: 'warm' } },
    })
  })

  it('goes on from the blocks that failed and are still in the flow, when another one was deleted', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'gone', error: 'Zendesk is down.' },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps })).toEqual({
      blockIds: ['s'],
      steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } }],
      outputs: { ticket: { id: '7' } },
    })
  })

  it('finds nothing to go on from unless a block failed and is still in the flow', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: FLOW_YES_PORT, values: { text: 'Hello there' } },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: FLOW_RUN_STOPPED, steps })).toBeNull()
    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps: null })).toBeNull()
    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps: [{ blockId: 'gone', error: 'x' }] })).toBeNull()
  })

  it('keeps the note of a draft that was sent back, for the agent that writes it again', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: FLOW_AGAIN_PORT, values: { text: 'Hello there', note: 'Say sorry first.' } },
      { blockId: 'b', error: 'Model is down' },
    ]

    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps }).outputs).toEqual({
      ticket: { id: '7' },
      draft: { reply: 'Hello there', tone: 'warm' },
      yes: { text: 'Hello there', note: 'Say sorry first.' },
      [FLOW_NOTES_KEY]: { draft: 'Say sorry first.' },
    })
  })

  it('keeps the note for every try of the agent until the person answers its new draft', () => {
    const guard = { id: 'g', type: FLOW_GUARD_BLOCK, ref: 'check', values: { text: '@draft.reply' } }
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
        guard,
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'g', max: null },
        { from: 'g', port: FLOW_PASS_PORT, to: 'q', max: null },
        { from: 'g', port: FLOW_WARN_PORT, to: 'b', max: 2 },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: FLOW_AGAIN_PORT, values: { text: 'Hi', note: 'Say sorry first.' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Sorry, hi', tone: 'warm' } },
      { blockId: 'g', port: FLOW_WARN_PORT, values: { warnings: 'Too short.' } },
      { blockId: 'b', error: 'Model is down' },
    ]

    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps }).outputs[FLOW_NOTES_KEY]).toEqual({
      draft: 'Say sorry first.',
    })
  })

  it('drops the note once the person answered the draft written with it', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '7' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Hi', tone: 'warm' } },
      { blockId: 'q', port: FLOW_AGAIN_PORT, values: { text: 'Hi', note: 'Say sorry first.' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Sorry, hi', tone: 'warm' } },
      { blockId: 'q', port: FLOW_YES_PORT, values: { text: 'Sorry, hi' } },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps }).outputs).toEqual({
      ticket: { id: '7' },
      draft: { reply: 'Sorry, hi', tone: 'warm' },
      yes: { text: 'Sorry, hi' },
      [FLOW_NOTES_KEY]: {},
    })
  })

  it('skips steps of blocks that are gone and approvals whose field was never given', () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK, ref: 'ticket', values: {} },
        { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', values: {} },
        { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', values: { text: '@draft.reply' } },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, ref: 'slack', values: {} },
      ],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
        { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
      ],
    }
    const steps = [
      { blockId: 'gone', values: {} },
      { blockId: 'q', port: FLOW_NO_PORT, values: { text: 'No' } },
      { blockId: 's', error: 'not_in_channel' },
    ]

    expect(findGoOnStart(graph, { status: FLOW_RUN_FAILED, steps }).outputs).toEqual({ yes: { text: 'No' } })
  })
})

import { describe, it, expect } from 'vitest'
import {
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_GMAIL_EMAILS_BLOCK,
  FLOW_GMAIL_LABEL_BLOCK,
  FLOW_GMAIL_REPLY_BLOCK,
  FLOW_GMAIL_SEND,
  FLOW_GUARD_BLOCK,
  FLOW_MAX_BLOCKS,
  FLOW_MAX_LINES,
  FLOW_MAX_LOOP_TIMES,
  FLOW_NO_PORT,
  FLOW_OPERATOR_IS,
  FLOW_OUT_PORT,
  FLOW_PASS_PORT,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_SPENT_PORT,
  FLOW_WARN_PORT,
  FLOW_YES_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
  GMAIL_WRITE_DRAFT,
  JEV_LEGAL_DOCUMENT,
} from '../constants.js'
import { findDraftingAgent, findFlowProblem, parseFlowGraph } from './graph.js'
import { supportInboxValuesFixture } from '../__fixtures__/zendesk-view.js'

describe('parseFlowGraph', () => {
  it('accepts a flow and marks its lines as not going back', () => {
    const tickets = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 300,
      values: supportInboxValuesFixture,
    }
    const triage = {
      id: 'b',
      type: FLOW_AGENT_BLOCK,
      title: 'Triage',
      ref: 'triage',
      x: 312,
      y: 300,
      values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
    }

    const { value } = parseFlowGraph({
      blocks: [{ ...tickets, title: ' New tickets ' }, triage],
      lines: [{ from: 'a', port: FLOW_OUT_PORT, to: 'b' }],
    })

    expect(value.blocks[0]).toEqual(tickets)
    expect(value.lines).toEqual([{ from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }])
  })

  it('accepts a line that goes back with its maximum and a way out after the tries', () => {
    const blocks = [
      {
        id: 'a',
        type: FLOW_ZENDESK_TICKETS_BLOCK,
        title: 'New tickets',
        ref: 'ticket',
        x: 48,
        y: 300,
        values: supportInboxValuesFixture,
      },
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Triage',
        ref: 'triage',
        x: 312,
        y: 300,
        values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
      },
      {
        id: 'c',
        type: FLOW_CONDITION_BLOCK,
        title: 'Is it urgent?',
        ref: 'urgent',
        x: 576,
        y: 300,
        values: { field: '@triage.urgency', operator: FLOW_OPERATOR_IS, value: 'high' },
      },
      {
        id: 'd',
        type: FLOW_SLACK_MESSAGE_BLOCK,
        title: 'Tell the team',
        ref: 'slack',
        x: 840,
        y: 190,
        values: { channel: '#support-urgent', text: '@triage.summary' },
      },
      {
        id: 'e',
        type: FLOW_ZENDESK_NOTE_BLOCK,
        title: 'Leave a note',
        ref: 'note',
        x: 840,
        y: 410,
        values: { text: '@triage.summary' },
      },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b' },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c' },
      { from: 'c', port: FLOW_YES_PORT, to: 'd' },
      { from: 'c', port: FLOW_NO_PORT, to: 'e' },
      { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
      { from: 'c', port: FLOW_SPENT_PORT, to: 'd' },
    ]

    const { value } = parseFlowGraph({ blocks, lines })

    expect(value.lines.slice(-2)).toEqual([
      { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
      { from: 'c', port: FLOW_SPENT_PORT, to: 'd', max: null },
    ])
  })

  it.each([
    [null, 'The flow needs a list of blocks and a list of lines.'],
    [
      {
        blocks: Array(FLOW_MAX_BLOCKS + 1).fill({
          id: 'b',
          type: FLOW_AGENT_BLOCK,
          title: 'Triage',
          ref: 'triage',
          x: 312,
          y: 300,
          values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
        }),
        lines: [],
      },
      `A flow can have up to ${FLOW_MAX_BLOCKS} blocks.`,
    ],
    [
      { blocks: [], lines: Array(FLOW_MAX_LINES + 1).fill({ from: 'a', port: FLOW_OUT_PORT, to: 'b' }) },
      `A flow can have up to ${FLOW_MAX_LINES} lines.`,
    ],
  ])('rejects a flow of the wrong shape or size (%#)', (graph, message) => {
    expect(parseFlowGraph(graph).error).toBe(message)
  })

  it.each([
    ['text', 'Every block must be an object.'],
    [
      {
        id: 'B-1',
        type: FLOW_AGENT_BLOCK,
        title: 'Triage',
        ref: 'triage',
        x: 312,
        y: 300,
        values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
      },
      'Every block needs an id of up to 12 lowercase letters or digits.',
    ],
    [
      {
        id: 'b',
        type: 'constructor',
        title: 'Triage',
        ref: 'triage',
        x: 312,
        y: 300,
        values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
      },
      'There is no block of type "constructor".',
    ],
    [
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: '  ',
        ref: 'triage',
        x: 312,
        y: 300,
        values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
      },
      'Every block needs a name of up to 80 characters.',
    ],
    [
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Triage',
        ref: 'Triage',
        x: 312,
        y: 300,
        values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
      },
      'The short name of "Triage" must use lowercase letters, digits and underscores.',
    ],
    [
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Triage',
        ref: 'constructor',
        x: 312,
        y: 300,
        values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
      },
      '"constructor" cannot be the short name of "Triage": Soporti uses that word itself. Pick another.',
    ],
    [
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Triage',
        ref: 'triage',
        x: '312',
        y: 300,
        values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
      },
      '"Triage" needs a place on the canvas.',
    ],
    [
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', x: 312, y: 300, values: { prompt: 7 } },
      '"What it has to do" in "Triage" must be text.',
    ],
  ])('rejects an invalid block (%#)', (block, message) => {
    expect(parseFlowGraph({ blocks: [block], lines: [] }).error).toBe(message)
  })

  it.each([
    [
      [
        {
          id: 'b',
          type: FLOW_AGENT_BLOCK,
          title: 'Triage',
          ref: 'triage',
          x: 312,
          y: 300,
          values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
        },
        {
          id: 'b',
          type: FLOW_CONDITION_BLOCK,
          title: 'Is it urgent?',
          ref: 'urgent',
          x: 576,
          y: 300,
          values: { field: '@triage.urgency', operator: FLOW_OPERATOR_IS, value: 'high' },
        },
      ],
      'Two blocks have the same id.',
    ],
    [
      [
        {
          id: 'b',
          type: FLOW_AGENT_BLOCK,
          title: 'Triage',
          ref: 'triage',
          x: 312,
          y: 300,
          values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
        },
        {
          id: 'c',
          type: FLOW_CONDITION_BLOCK,
          title: 'Is it urgent?',
          ref: 'triage',
          x: 576,
          y: 300,
          values: { field: '@triage.urgency', operator: FLOW_OPERATOR_IS, value: 'high' },
        },
      ],
      'Two blocks have the short name "triage".',
    ],
    [
      [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          title: 'New tickets',
          ref: 'ticket',
          x: 48,
          y: 300,
          values: supportInboxValuesFixture,
        },
        {
          id: 'z',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          title: 'New tickets',
          ref: 'other',
          x: 48,
          y: 300,
          values: supportInboxValuesFixture,
        },
      ],
      'A flow can only have one block that starts it.',
    ],
  ])('rejects blocks that clash (%#)', (blocks, message) => {
    expect(parseFlowGraph({ blocks, lines: [] }).error).toBe(message)
  })

  it.each([
    ['text', 'Every line must be an object.'],
    [{ from: 'a', port: FLOW_OUT_PORT, to: 'x' }, 'Every line must join two blocks of the flow.'],
    [{ from: 'b', port: FLOW_OUT_PORT, to: 'b' }, 'A line cannot join "Triage" to itself.'],
    [{ from: 'b', port: FLOW_OUT_PORT, to: 'a' }, 'No line can lead into "New tickets": it starts the flow.'],
    [{ from: 'c', port: FLOW_OUT_PORT, to: 'd' }, '"Is it urgent?" has no way out called "out".'],
    [
      { from: 'c', port: FLOW_NO_PORT, to: 'b', max: FLOW_MAX_LOOP_TIMES + 1 },
      `A line that goes back can do it between 1 and ${FLOW_MAX_LOOP_TIMES} times.`,
    ],
    [
      { from: 'c', port: FLOW_SPENT_PORT, to: 'b', max: 2 },
      'The way out of "Is it urgent?" after its tries cannot go back.',
    ],
  ])('rejects an invalid line (%#)', (line, message) => {
    const blocks = [
      {
        id: 'a',
        type: FLOW_ZENDESK_TICKETS_BLOCK,
        title: 'New tickets',
        ref: 'ticket',
        x: 48,
        y: 300,
        values: supportInboxValuesFixture,
      },
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Triage',
        ref: 'triage',
        x: 312,
        y: 300,
        values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
      },
      {
        id: 'c',
        type: FLOW_CONDITION_BLOCK,
        title: 'Is it urgent?',
        ref: 'urgent',
        x: 576,
        y: 300,
        values: { field: '@triage.urgency', operator: FLOW_OPERATOR_IS, value: 'high' },
      },
      {
        id: 'd',
        type: FLOW_SLACK_MESSAGE_BLOCK,
        title: 'Tell the team',
        ref: 'slack',
        x: 840,
        y: 190,
        values: { channel: '#support-urgent', text: '@triage.summary' },
      },
      {
        id: 'e',
        type: FLOW_ZENDESK_NOTE_BLOCK,
        title: 'Leave a note',
        ref: 'note',
        x: 840,
        y: 410,
        values: { text: '@triage.summary' },
      },
    ]

    expect(parseFlowGraph({ blocks, lines: [line] }).error).toBe(message)
  })

  it.each([
    [
      [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b' },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c' },
        { from: 'c', port: FLOW_YES_PORT, to: 'd' },
        { from: 'c', port: FLOW_NO_PORT, to: 'e' },
        { from: 'a', port: FLOW_OUT_PORT, to: 'b' },
      ],
      'Two lines join the same blocks.',
    ],
    [
      [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b' },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c' },
        { from: 'c', port: FLOW_YES_PORT, to: 'd' },
        { from: 'c', port: FLOW_NO_PORT, to: 'e' },
        { from: 'c', port: FLOW_NO_PORT, to: 'b' },
      ],
      'goes back: say how many times it can do it.',
    ],
    [
      [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b' },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c' },
        { from: 'c', port: FLOW_YES_PORT, to: 'd' },
        { from: 'c', port: FLOW_NO_PORT, to: 'e' },
        { from: 'd', port: FLOW_OUT_PORT, to: 'e', max: 2 },
      ],
      'does not go back to an earlier block.',
    ],
    [
      [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b' },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c' },
        { from: 'c', port: FLOW_YES_PORT, to: 'd' },
        { from: 'c', port: FLOW_NO_PORT, to: 'e' },
        { from: 'c', port: FLOW_SPENT_PORT, to: 'd' },
      ],
      'has no line that goes back, so it cannot have a way out',
    ],
    [
      [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b' },
        { from: 'b', port: FLOW_OUT_PORT, to: 'c' },
        { from: 'c', port: FLOW_YES_PORT, to: 'd' },
        { from: 'c', port: FLOW_NO_PORT, to: 'e' },
        { from: 'c', port: FLOW_NO_PORT, to: 'b', max: 2 },
        { from: 'c', port: FLOW_SPENT_PORT, to: 'b' },
      ],
      'The way out of "Is it urgent?" after its tries cannot go back.',
    ],
  ])('rejects lines that do not fit together (%#)', (lines, message) => {
    const blocks = [
      {
        id: 'a',
        type: FLOW_ZENDESK_TICKETS_BLOCK,
        title: 'New tickets',
        ref: 'ticket',
        x: 48,
        y: 300,
        values: supportInboxValuesFixture,
      },
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Triage',
        ref: 'triage',
        x: 312,
        y: 300,
        values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
      },
      {
        id: 'c',
        type: FLOW_CONDITION_BLOCK,
        title: 'Is it urgent?',
        ref: 'urgent',
        x: 576,
        y: 300,
        values: { field: '@triage.urgency', operator: FLOW_OPERATOR_IS, value: 'high' },
      },
      {
        id: 'd',
        type: FLOW_SLACK_MESSAGE_BLOCK,
        title: 'Tell the team',
        ref: 'slack',
        x: 840,
        y: 190,
        values: { channel: '#support-urgent', text: '@triage.summary' },
      },
      {
        id: 'e',
        type: FLOW_ZENDESK_NOTE_BLOCK,
        title: 'Leave a note',
        ref: 'note',
        x: 840,
        y: 410,
        values: { text: '@triage.summary' },
      },
    ]

    expect(parseFlowGraph({ blocks, lines }).error).toContain(message)
  })
})

describe('findFlowProblem', () => {
  it('asks for a block that starts the flow', () => {
    expect(
      findFlowProblem({
        blocks: [
          {
            id: 'b',
            type: FLOW_AGENT_BLOCK,
            title: 'Triage',
            ref: 'triage',
            x: 312,
            y: 300,
            values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
          },
        ],
        lines: [],
      })
    ).toBe('Add a block that starts the flow.')
  })

  it('names the first block with a required field left empty', () => {
    const graph = {
      blocks: [
        {
          id: 'a',
          type: FLOW_ZENDESK_TICKETS_BLOCK,
          title: 'New tickets',
          ref: 'ticket',
          x: 48,
          y: 300,
          values: supportInboxValuesFixture,
        },
        {
          id: 'd',
          type: FLOW_SLACK_MESSAGE_BLOCK,
          title: 'Tell the team',
          ref: 'slack',
          x: 840,
          y: 190,
          values: { channel: '#support-urgent', text: '' },
        },
      ],
      lines: [],
    }

    expect(findFlowProblem(graph)).toBe('Fill in "Message" in "Tell the team".')
  })

  it('names a block that works on a start the flow does not have', () => {
    const tickets = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 300,
      values: supportInboxValuesFixture,
    }
    const reply = {
      id: 'r',
      type: FLOW_GMAIL_REPLY_BLOCK,
      title: 'Answer',
      ref: 'reply',
      values: { how: GMAIL_WRITE_DRAFT, text: 'Hi' },
    }
    const label = {
      id: 'l',
      type: FLOW_GMAIL_LABEL_BLOCK,
      title: 'Label it',
      ref: 'label',
      values: { label: 'Soporti/Question' },
    }

    expect(findFlowProblem({ blocks: [tickets, reply], lines: [] })).toBe(
      '"Answer" works on what started the flow, so the flow has to start with New emails.'
    )
    expect(findFlowProblem({ blocks: [tickets, label], lines: [] })).toBe(
      '"Label it" works on what started the flow, so the flow has to start with New emails.'
    )
  })

  it('returns null for a flow that can run', () => {
    const blocks = [
      {
        id: 'a',
        type: FLOW_ZENDESK_TICKETS_BLOCK,
        title: 'New tickets',
        ref: 'ticket',
        x: 48,
        y: 300,
        values: supportInboxValuesFixture,
      },
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Triage',
        ref: 'triage',
        x: 312,
        y: 300,
        values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
      },
      {
        id: 'c',
        type: FLOW_CONDITION_BLOCK,
        title: 'Is it urgent?',
        ref: 'urgent',
        x: 576,
        y: 300,
        values: { field: '@triage.urgency', operator: FLOW_OPERATOR_IS, value: 'high' },
      },
      {
        id: 'd',
        type: FLOW_SLACK_MESSAGE_BLOCK,
        title: 'Tell the team',
        ref: 'slack',
        x: 840,
        y: 190,
        values: { channel: '#support-urgent', text: '@triage.summary' },
      },
      {
        id: 'e',
        type: FLOW_ZENDESK_NOTE_BLOCK,
        title: 'Leave a note',
        ref: 'note',
        x: 840,
        y: 410,
        values: { text: '@triage.summary' },
      },
    ]
    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'b' },
      { from: 'b', port: FLOW_OUT_PORT, to: 'c' },
      { from: 'c', port: FLOW_YES_PORT, to: 'd' },
      { from: 'c', port: FLOW_NO_PORT, to: 'e' },
    ]

    expect(findFlowProblem({ blocks, lines })).toBeNull()
  })

  it('refuses to turn on a flow whose email sends or whose condition reads from a block it does not have', () => {
    const emails = {
      id: 'm',
      type: FLOW_GMAIL_EMAILS_BLOCK,
      title: 'New emails',
      ref: 'email',
      values: { query: 'in:inbox' },
    }
    const yes = { id: 'y', type: FLOW_APPROVAL_BLOCK, title: 'Send it?', ref: 'yes', values: { text: '@draft.reply' } }
    const send = {
      id: 's',
      type: FLOW_GMAIL_REPLY_BLOCK,
      title: 'Send it',
      ref: 'sent',
      values: { how: FLOW_GMAIL_SEND, text: '@yes.text' },
    }
    const check = {
      id: 'c',
      type: FLOW_CONDITION_BLOCK,
      title: 'Urgent?',
      ref: 'urgent',
      values: { field: '@triage.urgency', operator: FLOW_OPERATOR_IS, value: 'high' },
    }
    const tell = {
      id: 't',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Tell the team',
      ref: 'told',
      values: { channel: 'support', text: 'New email from @email.from, cc @ana.garcia' },
    }
    const sent = [
      { from: 'm', port: FLOW_OUT_PORT, to: 'y', max: null },
      { from: 'y', port: FLOW_YES_PORT, to: 's', max: null },
    ]
    const checked = [
      { from: 'm', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_YES_PORT, to: 't', max: null },
    ]

    const sendsItself = { ...send, values: { how: FLOW_GMAIL_SEND, text: 'Hi,\n\n@draft.reply' } }
    const sure = { id: 'z', type: FLOW_APPROVAL_BLOCK, title: 'Sure?', ref: 'sure', values: { text: '@yes.text' } }
    const sendsSure = { ...send, values: { how: FLOW_GMAIL_SEND, text: '@sure.text' } }
    const throughSure = [
      ...sent.slice(0, 1),
      { from: 'y', port: FLOW_YES_PORT, to: 'z', max: null },
      { from: 'z', port: FLOW_YES_PORT, to: 's', max: null },
    ]

    expect(findFlowProblem({ blocks: [emails, yes, send], lines: sent })).toBe(
      '"Send it?" uses @draft.reply, but this flow has no block @draft. Point it at a block the flow has.'
    )
    expect(findFlowProblem({ blocks: [emails, yes, sure, sendsSure], lines: throughSure })).toBe(
      '"Send it?" uses @draft.reply, but this flow has no block @draft. Point it at a block the flow has.'
    )
    expect(findFlowProblem({ blocks: [emails, yes, sendsItself], lines: sent })).toBe(
      '"Send it" uses @draft.reply, but this flow has no block @draft. Point it at a block the flow has.'
    )
    expect(findFlowProblem({ blocks: [emails, check, tell], lines: checked })).toBe(
      '"Urgent?" uses @triage.urgency, but this flow has no block @triage. Point it at a block the flow has.'
    )
    expect(
      findFlowProblem({ blocks: [emails, tell], lines: [{ from: 'm', port: FLOW_OUT_PORT, to: 't', max: null }] })
    ).toBeNull()
  })

  it('asks for a yes that shows the warnings of a guard before an email sends them', () => {
    const emails = {
      id: 'm',
      type: FLOW_GMAIL_EMAILS_BLOCK,
      title: 'New emails',
      ref: 'email',
      values: { query: 'in:inbox' },
    }
    const agent = {
      id: 'a',
      type: FLOW_AGENT_BLOCK,
      title: 'Write it',
      ref: 'draft',
      values: { prompt: '@email.body' },
    }
    const guard = {
      id: 'g',
      type: FLOW_GUARD_BLOCK,
      title: 'Check it',
      ref: 'guard',
      values: { text: '@draft.answer', guard: { id: JEV_LEGAL_DOCUMENT, title: 'Legal' } },
    }
    const yes = { id: 'y', type: FLOW_APPROVAL_BLOCK, title: 'Send it?', ref: 'yes', values: { text: '@draft.answer' } }
    const send = {
      id: 's',
      type: FLOW_GMAIL_REPLY_BLOCK,
      title: 'Send it',
      ref: 'sent',
      values: { how: FLOW_GMAIL_SEND, text: '@guard.warnings' },
    }
    const lines = [
      { from: 'm', port: FLOW_OUT_PORT, to: 'a', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 'g', max: null },
      { from: 'g', port: FLOW_WARN_PORT, to: 'y', max: null },
      { from: 'y', port: FLOW_YES_PORT, to: 's', max: null },
    ]
    const showsWarnings = { ...yes, values: { text: '@guard.warnings' } }

    expect(findFlowProblem({ blocks: [emails, agent, guard, yes, send], lines })).toBe(
      '"Send it" sends what earlier blocks wrote, so it needs an Ask for a yes that shows what it sends, between them and it, or to leave a draft.'
    )
    expect(findFlowProblem({ blocks: [emails, agent, guard, showsWarnings, send], lines })).toBeNull()
  })

  it('asks for a yes that shows what an email sends from each agent or bot that wrote it, before the email', () => {
    const emails = {
      id: 'm',
      type: FLOW_GMAIL_EMAILS_BLOCK,
      title: 'New emails',
      ref: 'email',
      values: { query: 'in:inbox' },
    }
    const agent = {
      id: 'a',
      type: FLOW_AGENT_BLOCK,
      title: 'Write it',
      ref: 'draft',
      values: { prompt: '@email.body' },
    }
    const yes = {
      id: 'y',
      type: FLOW_APPROVAL_BLOCK,
      title: 'Check it',
      ref: 'check',
      values: { text: '@draft.answer' },
    }
    const send = {
      id: 's',
      type: FLOW_GMAIL_REPLY_BLOCK,
      title: 'Send it',
      ref: 'sent',
      values: { how: FLOW_GMAIL_SEND, text: '@draft.answer' },
    }
    const thanks = { ...send, values: { how: FLOW_GMAIL_SEND, text: 'We got your email.' } }
    const blocks = [emails, agent, yes, send]
    const straight = [
      { from: 'm', port: FLOW_OUT_PORT, to: 'a', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 's', max: null },
    ]
    const throughYes = [
      { from: 'm', port: FLOW_OUT_PORT, to: 'a', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 'y', max: null },
      { from: 'y', port: FLOW_YES_PORT, to: 's', max: null },
    ]
    const throughNo = [...throughYes.slice(0, 2), { from: 'y', port: FLOW_NO_PORT, to: 's', max: null }]
    const problem =
      '"Send it" sends what earlier blocks wrote, so it needs an Ask for a yes that shows what it sends, between them and it, or to leave a draft.'
    const yesFirst = { ...yes, values: { text: '@email.body' } }
    const agentAfterYes = [
      { from: 'm', port: FLOW_OUT_PORT, to: 'y', max: null },
      { from: 'y', port: FLOW_YES_PORT, to: 'a', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 's', max: null },
    ]

    expect(findFlowProblem({ blocks, lines: straight })).toBe(problem)
    expect(findFlowProblem({ blocks, lines: throughNo })).toBe(problem)
    expect(findFlowProblem({ blocks, lines: straight }, { isTesting: true })).toBeNull()
    expect(findFlowProblem({ blocks: [emails, yesFirst, agent, send], lines: agentAfterYes })).toBe(problem)

    const recheck = { ...yes, id: 'q', ref: 'recheck', values: { text: '@draft.answer' } }
    const echoed = { ...send, values: { how: FLOW_GMAIL_SEND, text: '@recheck.text' } }
    const toRecheck = [...agentAfterYes.slice(0, 2), { from: 'a', port: FLOW_OUT_PORT, to: 'q', max: null }]

    expect(
      findFlowProblem({
        blocks: [emails, yesFirst, agent, recheck, echoed],
        lines: [...toRecheck, { from: 'q', port: FLOW_NO_PORT, to: 's', max: null }],
      })
    ).toBe(problem)
    expect(
      findFlowProblem({
        blocks: [emails, yesFirst, agent, recheck, echoed],
        lines: [...toRecheck, { from: 'q', port: FLOW_YES_PORT, to: 's', max: null }],
      })
    ).toBeNull()
    expect(
      findFlowProblem({
        blocks: [emails, yesFirst, agent, { ...send, values: { how: FLOW_GMAIL_SEND, text: 'Thanks @email.from' } }],
        lines: agentAfterYes,
      })
    ).toBeNull()
    expect(
      findFlowProblem({
        blocks: [emails, yesFirst, { ...send, values: { how: FLOW_GMAIL_SEND, text: '@check.text' } }],
        lines: [
          { from: 'm', port: FLOW_OUT_PORT, to: 'y', max: null },
          { from: 'y', port: FLOW_NO_PORT, to: 's', max: null },
        ],
      })
    ).toBe(problem)
    expect(findFlowProblem({ blocks, lines: throughYes })).toBeNull()

    const greets = { ...send, values: { how: FLOW_GMAIL_SEND, text: 'Hi @email.from,\n\n@draft.answer' } }
    const showsNote = { ...yes, id: 'q', ref: 'again', values: { text: 'Still fine? @check.note' } }

    expect(findFlowProblem({ blocks: [emails, agent, yes, greets], lines: throughYes })).toBeNull()
    expect(
      findFlowProblem({
        blocks: [emails, agent, yes, showsNote, send],
        lines: [
          ...throughYes.slice(0, 2),
          { from: 'y', port: FLOW_NO_PORT, to: 'q', max: null },
          { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
        ],
      })
    ).toBe(problem)

    const showsCheck = { ...yes, id: 'q', ref: 'again', values: { text: 'Still fine? @check.text' } }

    expect(
      findFlowProblem({
        blocks: [emails, agent, yes, showsCheck, send],
        lines: [
          ...throughYes.slice(0, 2),
          { from: 'y', port: FLOW_NO_PORT, to: 'q', max: null },
          { from: 'q', port: FLOW_YES_PORT, to: 's', max: null },
        ],
      })
    ).toBeNull()
    expect(
      findFlowProblem({ blocks: [emails, agent, { ...yes, values: { text: 'Ready?' } }, send], lines: throughYes })
    ).toBe(problem)
    expect(
      findFlowProblem({
        blocks: [emails, agent, { ...yes, values: { text: '@draft.summary' } }, send],
        lines: throughYes,
      })
    ).toBe(problem)
    expect(findFlowProblem({ blocks: [emails, agent, thanks], lines: straight })).toBeNull()
    expect(
      findFlowProblem({
        blocks: [emails, agent, { ...send, values: { how: GMAIL_WRITE_DRAFT, text: '@draft.answer' } }],
        lines: straight,
      })
    ).toBeNull()
  })
})

describe('findDraftingAgent', () => {
  it('finds the agent that wrote the text when only checks lie between them', () => {
    const agent = { id: 'a', type: FLOW_AGENT_BLOCK, title: 'Write it', ref: 'draft', values: { prompt: 'Answer' } }
    const guard = {
      id: 'g',
      type: FLOW_GUARD_BLOCK,
      title: 'Check it',
      ref: 'guard',
      values: { text: '@draft.answer' },
    }
    const yes = { id: 'y', type: FLOW_APPROVAL_BLOCK, title: 'Send it?', ref: 'yes', values: { text: '@draft.answer' } }
    const slack = {
      id: 's',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Post it',
      ref: 'post',
      values: { text: '@draft.answer' },
    }
    const blocks = [agent, guard, yes, slack]

    const lines = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'g', max: null },
      { from: 'g', port: FLOW_PASS_PORT, to: 'y', max: null },
      { from: 'g', port: FLOW_WARN_PORT, to: 'a', max: 2 },
      { from: 'g', port: FLOW_SPENT_PORT, to: 's', max: null },
      { from: 'y', port: FLOW_YES_PORT, to: 's', max: null },
    ]

    expect(findDraftingAgent({ blocks, lines }, 'y')).toBe(agent)
  })

  it('finds none when drafting again would post or send something again on the way', () => {
    const agent = { id: 'a', type: FLOW_AGENT_BLOCK, title: 'Write it', ref: 'draft', values: { prompt: 'Answer' } }
    const guard = {
      id: 'g',
      type: FLOW_GUARD_BLOCK,
      title: 'Check it',
      ref: 'guard',
      values: { text: '@draft.answer' },
    }
    const yes = { id: 'y', type: FLOW_APPROVAL_BLOCK, title: 'Send it?', ref: 'yes', values: { text: '@draft.answer' } }
    const slack = {
      id: 's',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Post it',
      ref: 'post',
      values: { text: '@draft.answer' },
    }
    const blocks = [agent, guard, yes, slack]

    const through = [
      { from: 'a', port: FLOW_OUT_PORT, to: 's', max: null },
      { from: 's', port: FLOW_OUT_PORT, to: 'y', max: null },
    ]
    const beside = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'y', max: null },
      { from: 'a', port: FLOW_OUT_PORT, to: 's', max: null },
    ]

    const afterIf = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_YES_PORT, to: 's', max: null },
      { from: 'c', port: FLOW_NO_PORT, to: 'y', max: null },
      { from: 's', port: FLOW_OUT_PORT, to: 'y', max: null },
    ]
    const condition = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it long?', ref: 'long', values: {} }

    expect(findDraftingAgent({ blocks, lines: through }, 'y')).toBeNull()
    expect(findDraftingAgent({ blocks, lines: beside }, 'y')).toBeNull()
    expect(findDraftingAgent({ blocks: [...blocks, condition], lines: afterIf }, 'y')).toBeNull()
  })

  it('finds it when an If or the tries of a guard lead to the yes, whatever their other ways do', () => {
    const agent = { id: 'a', type: FLOW_AGENT_BLOCK, title: 'Write it', ref: 'draft', values: { prompt: 'Answer' } }
    const guard = {
      id: 'g',
      type: FLOW_GUARD_BLOCK,
      title: 'Check it',
      ref: 'guard',
      values: { text: '@draft.answer' },
    }
    const yes = { id: 'y', type: FLOW_APPROVAL_BLOCK, title: 'Send it?', ref: 'yes', values: { text: '@draft.answer' } }
    const slack = {
      id: 's',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Post it',
      ref: 'post',
      values: { text: '@draft.answer' },
    }
    const blocks = [agent, guard, yes, slack]

    const condition = { id: 'c', type: FLOW_CONDITION_BLOCK, title: 'Is it long?', ref: 'long', values: {} }
    const branches = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'c', max: null },
      { from: 'c', port: FLOW_YES_PORT, to: 'y', max: null },
      { from: 'c', port: FLOW_NO_PORT, to: 's', max: null },
    ]
    const afterTries = [
      { from: 'a', port: FLOW_OUT_PORT, to: 'g', max: null },
      { from: 'g', port: FLOW_WARN_PORT, to: 'a', max: 2 },
      { from: 'g', port: FLOW_PASS_PORT, to: 's', max: null },
      { from: 'g', port: FLOW_SPENT_PORT, to: 'y', max: null },
    ]

    expect(findDraftingAgent({ blocks: [...blocks, condition], lines: branches }, 'y')).toBe(agent)
    expect(findDraftingAgent({ blocks, lines: afterTries }, 'y')).toBe(agent)
  })

  it('finds none when the agent does not lead to the yes', () => {
    const agent = { id: 'a', type: FLOW_AGENT_BLOCK, title: 'Write it', ref: 'draft', values: { prompt: 'Answer' } }
    const guard = {
      id: 'g',
      type: FLOW_GUARD_BLOCK,
      title: 'Check it',
      ref: 'guard',
      values: { text: '@draft.answer' },
    }
    const yes = { id: 'y', type: FLOW_APPROVAL_BLOCK, title: 'Send it?', ref: 'yes', values: { text: '@draft.answer' } }
    const slack = {
      id: 's',
      type: FLOW_SLACK_MESSAGE_BLOCK,
      title: 'Post it',
      ref: 'post',
      values: { text: '@draft.answer' },
    }
    const blocks = [agent, guard, yes, slack]

    expect(findDraftingAgent({ blocks, lines: [] }, 'y')).toBeNull()
  })
})

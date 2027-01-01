import { describe, it, expect } from 'vitest'
import { FLOW_MAX_BLOCKS, FLOW_MAX_LINES, FLOW_MAX_LOOP_TIMES } from '../constants.js'
import { findDraftingAgent, findFlowProblem, parseFlowGraph } from './graph.js'

const TICKETS = {
  id: 'a',
  type: 'zendesk_tickets',
  title: 'New tickets',
  ref: 'ticket',
  x: 48,
  y: 300,
  values: { view: { id: '360001', title: 'Support inbox' }, mode: 'ticket' },
}
const TRIAGE = {
  id: 'b',
  type: 'agent',
  title: 'Triage',
  ref: 'triage',
  x: 312,
  y: 300,
  values: { prompt: 'Read @ticket.body', sources: ['zendesk'], outputs: ['urgency', 'summary'] },
}
const URGENT = {
  id: 'c',
  type: 'condition',
  title: 'Is it urgent?',
  ref: 'urgent',
  x: 576,
  y: 300,
  values: { field: '@triage.urgency', operator: 'is', value: 'high' },
}
const SLACK = {
  id: 'd',
  type: 'slack_message',
  title: 'Tell the team',
  ref: 'slack',
  x: 840,
  y: 190,
  values: { channel: '#support-urgent', text: '@triage.summary' },
}
const NOTE = {
  id: 'e',
  type: 'zendesk_note',
  title: 'Leave a note',
  ref: 'note',
  x: 840,
  y: 410,
  values: { text: '@triage.summary' },
}
const BLOCKS = [TICKETS, TRIAGE, URGENT, SLACK, NOTE]
const LINES = [
  { from: 'a', port: 'out', to: 'b' },
  { from: 'b', port: 'out', to: 'c' },
  { from: 'c', port: 'yes', to: 'd' },
  { from: 'c', port: 'no', to: 'e' },
]

describe('parseFlowGraph', () => {
  it('accepts a flow and marks its lines as not going back', () => {
    const { value } = parseFlowGraph({ blocks: [{ ...TICKETS, title: ' New tickets ' }, TRIAGE], lines: [LINES[0]] })

    expect(value.blocks[0]).toEqual(TICKETS)
    expect(value.lines).toEqual([{ from: 'a', port: 'out', to: 'b', max: null }])
  })

  it('accepts a line that goes back with its maximum and a way out after the tries', () => {
    const lines = [...LINES, { from: 'c', port: 'no', to: 'b', max: 2 }, { from: 'c', port: 'spent', to: 'd' }]

    const { value } = parseFlowGraph({ blocks: BLOCKS, lines })

    expect(value.lines.slice(-2)).toEqual([
      { from: 'c', port: 'no', to: 'b', max: 2 },
      { from: 'c', port: 'spent', to: 'd', max: null },
    ])
  })

  it.each([
    [null, 'The flow needs a list of blocks and a list of lines.'],
    [
      { blocks: Array(FLOW_MAX_BLOCKS + 1).fill(TRIAGE), lines: [] },
      `A flow can have up to ${FLOW_MAX_BLOCKS} blocks.`,
    ],
    [{ blocks: [], lines: Array(FLOW_MAX_LINES + 1).fill(LINES[0]) }, `A flow can have up to ${FLOW_MAX_LINES} lines.`],
  ])('rejects a flow of the wrong shape or size (%#)', (graph, message) => {
    expect(parseFlowGraph(graph).error).toBe(message)
  })

  it.each([
    ['text', 'Every block must be an object.'],
    [{ ...TRIAGE, id: 'B-1' }, 'Every block needs an id of up to 12 lowercase letters or digits.'],
    [{ ...TRIAGE, type: 'constructor' }, 'There is no block of type "constructor".'],
    [{ ...TRIAGE, title: '  ' }, 'Every block needs a name of up to 80 characters.'],
    [{ ...TRIAGE, ref: 'Triage' }, 'The short name of "Triage" must use lowercase letters, digits and underscores.'],
    [{ ...TRIAGE, x: '312' }, '"Triage" needs a place on the canvas.'],
    [{ ...TRIAGE, values: { prompt: 7 } }, '"What it has to do" in "Triage" must be text.'],
  ])('rejects an invalid block (%#)', (block, message) => {
    expect(parseFlowGraph({ blocks: [block], lines: [] }).error).toBe(message)
  })

  it.each([
    [[TRIAGE, { ...URGENT, id: 'b' }], 'Two blocks have the same id.'],
    [[TRIAGE, { ...URGENT, ref: 'triage' }], 'Two blocks have the short name "triage".'],
    [[TICKETS, { ...TICKETS, id: 'z', ref: 'other' }], 'A flow can only have one block that starts it.'],
  ])('rejects blocks that clash (%#)', (blocks, message) => {
    expect(parseFlowGraph({ blocks, lines: [] }).error).toBe(message)
  })

  it.each([
    ['text', 'Every line must be an object.'],
    [{ from: 'a', port: 'out', to: 'x' }, 'Every line must join two blocks of the flow.'],
    [{ from: 'b', port: 'out', to: 'b' }, 'A line cannot join "Triage" to itself.'],
    [{ from: 'b', port: 'out', to: 'a' }, 'No line can lead into "New tickets": it starts the flow.'],
    [{ from: 'c', port: 'out', to: 'd' }, '"Is it urgent?" has no way out called "out".'],
    [
      { from: 'c', port: 'no', to: 'b', max: FLOW_MAX_LOOP_TIMES + 1 },
      `A line that goes back can do it between 1 and ${FLOW_MAX_LOOP_TIMES} times.`,
    ],
    [{ from: 'c', port: 'spent', to: 'b', max: 2 }, 'The way out of "Is it urgent?" after its tries cannot go back.'],
  ])('rejects an invalid line (%#)', (line, message) => {
    expect(parseFlowGraph({ blocks: BLOCKS, lines: [line] }).error).toBe(message)
  })

  it.each([
    [[...LINES, LINES[0]], 'Two lines join the same blocks.'],
    [[...LINES, { from: 'c', port: 'no', to: 'b' }], 'goes back: say how many times it can do it.'],
    [[...LINES, { from: 'd', port: 'out', to: 'e', max: 2 }], 'does not go back to an earlier block.'],
    [[...LINES, { from: 'c', port: 'spent', to: 'd' }], 'has no line that goes back, so it cannot have a way out'],
    [
      [...LINES, { from: 'c', port: 'no', to: 'b', max: 2 }, { from: 'c', port: 'spent', to: 'b' }],
      'The way out of "Is it urgent?" after its tries cannot go back.',
    ],
  ])('rejects lines that do not fit together (%#)', (lines, message) => {
    expect(parseFlowGraph({ blocks: BLOCKS, lines }).error).toContain(message)
  })
})

describe('findFlowProblem', () => {
  it('asks for a block that starts the flow', () => {
    expect(findFlowProblem({ blocks: [TRIAGE], lines: [] })).toBe('Add a block that starts the flow.')
  })

  it('names the first block with a required field left empty', () => {
    const graph = { blocks: [TICKETS, { ...SLACK, values: { channel: '#support-urgent', text: '' } }], lines: [] }

    expect(findFlowProblem(graph)).toBe('Fill in "Message" in "Tell the team".')
  })

  it('names a block that works on a start the flow does not have', () => {
    const reply = { id: 'r', type: 'gmail_reply', title: 'Answer', ref: 'reply', values: { how: 'draft', text: 'Hi' } }
    const label = {
      id: 'l',
      type: 'gmail_label',
      title: 'Label it',
      ref: 'label',
      values: { label: 'Soporti/Question' },
    }

    expect(findFlowProblem({ blocks: [TICKETS, reply], lines: [] })).toBe(
      '"Answer" works on what started the flow, so the flow has to start with New emails.'
    )
    expect(findFlowProblem({ blocks: [TICKETS, label], lines: [] })).toBe(
      '"Label it" works on what started the flow, so the flow has to start with New emails.'
    )
  })

  it('returns null for a flow that can run', () => {
    expect(findFlowProblem({ blocks: BLOCKS, lines: LINES })).toBeNull()
  })

  it('asks for a yes that shows what an email sends from each agent or bot that wrote it, before the email', () => {
    const emails = { id: 'm', type: 'gmail_emails', title: 'New emails', ref: 'email', values: { query: 'in:inbox' } }
    const agent = { id: 'a', type: 'agent', title: 'Write it', ref: 'draft', values: { prompt: '@email.body' } }
    const yes = { id: 'y', type: 'approval', title: 'Check it', ref: 'check', values: { text: '@draft.answer' } }
    const send = {
      id: 's',
      type: 'gmail_reply',
      title: 'Send it',
      ref: 'sent',
      values: { how: 'send', text: '@draft.answer' },
    }
    const thanks = { ...send, values: { how: 'send', text: 'We got your email.' } }
    const blocks = [emails, agent, yes, send]
    const straight = [
      { from: 'm', port: 'out', to: 'a', max: null },
      { from: 'a', port: 'out', to: 's', max: null },
    ]
    const throughYes = [
      { from: 'm', port: 'out', to: 'a', max: null },
      { from: 'a', port: 'out', to: 'y', max: null },
      { from: 'y', port: 'yes', to: 's', max: null },
    ]
    const throughNo = [...throughYes.slice(0, 2), { from: 'y', port: 'no', to: 's', max: null }]
    const problem =
      '"Send it" sends what earlier blocks wrote, so it needs an Ask for a yes that shows what it sends, between them and it, or to leave a draft.'
    const yesFirst = { ...yes, values: { text: '@email.body' } }
    const agentAfterYes = [
      { from: 'm', port: 'out', to: 'y', max: null },
      { from: 'y', port: 'yes', to: 'a', max: null },
      { from: 'a', port: 'out', to: 's', max: null },
    ]

    expect(findFlowProblem({ blocks, lines: straight })).toBe(problem)
    expect(findFlowProblem({ blocks, lines: throughNo })).toBe(problem)
    expect(findFlowProblem({ blocks, lines: straight }, { isTesting: true })).toBeNull()
    expect(findFlowProblem({ blocks: [emails, yesFirst, agent, send], lines: agentAfterYes })).toBe(problem)

    const recheck = { ...yes, id: 'q', ref: 'recheck', values: { text: '@draft.answer' } }
    const echoed = { ...send, values: { how: 'send', text: '@recheck.text' } }
    const toRecheck = [...agentAfterYes.slice(0, 2), { from: 'a', port: 'out', to: 'q', max: null }]

    expect(
      findFlowProblem({
        blocks: [emails, yesFirst, agent, recheck, echoed],
        lines: [...toRecheck, { from: 'q', port: 'no', to: 's', max: null }],
      })
    ).toBe(problem)
    expect(
      findFlowProblem({
        blocks: [emails, yesFirst, agent, recheck, echoed],
        lines: [...toRecheck, { from: 'q', port: 'yes', to: 's', max: null }],
      })
    ).toBeNull()
    expect(
      findFlowProblem({
        blocks: [emails, yesFirst, agent, { ...send, values: { how: 'send', text: 'Thanks @email.from' } }],
        lines: agentAfterYes,
      })
    ).toBeNull()
    expect(
      findFlowProblem({
        blocks: [emails, yesFirst, { ...send, values: { how: 'send', text: '@check.text' } }],
        lines: [
          { from: 'm', port: 'out', to: 'y', max: null },
          { from: 'y', port: 'no', to: 's', max: null },
        ],
      })
    ).toBe(problem)
    expect(findFlowProblem({ blocks, lines: throughYes })).toBeNull()

    const greets = { ...send, values: { how: 'send', text: 'Hi @email.from,\n\n@draft.answer' } }
    const showsNote = { ...yes, id: 'q', ref: 'again', values: { text: 'Still fine? @check.note' } }

    expect(findFlowProblem({ blocks: [emails, agent, yes, greets], lines: throughYes })).toBeNull()
    expect(
      findFlowProblem({
        blocks: [emails, agent, yes, showsNote, send],
        lines: [
          ...throughYes.slice(0, 2),
          { from: 'y', port: 'no', to: 'q', max: null },
          { from: 'q', port: 'yes', to: 's', max: null },
        ],
      })
    ).toBe(problem)

    const showsCheck = { ...yes, id: 'q', ref: 'again', values: { text: 'Still fine? @check.text' } }

    expect(
      findFlowProblem({
        blocks: [emails, agent, yes, showsCheck, send],
        lines: [
          ...throughYes.slice(0, 2),
          { from: 'y', port: 'no', to: 'q', max: null },
          { from: 'q', port: 'yes', to: 's', max: null },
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
        blocks: [emails, agent, { ...send, values: { how: 'draft', text: '@draft.answer' } }],
        lines: straight,
      })
    ).toBeNull()
  })
})

describe('findDraftingAgent', () => {
  const agent = { id: 'a', type: 'agent', title: 'Write it', ref: 'draft', values: { prompt: 'Answer' } }
  const guard = { id: 'g', type: 'guard', title: 'Check it', ref: 'guard', values: { text: '@draft.answer' } }
  const yes = { id: 'y', type: 'approval', title: 'Send it?', ref: 'yes', values: { text: '@draft.answer' } }
  const slack = { id: 's', type: 'slack_message', title: 'Post it', ref: 'post', values: { text: '@draft.answer' } }
  const blocks = [agent, guard, yes, slack]

  it('finds the agent that wrote the text when only checks lie between them', () => {
    const lines = [
      { from: 'a', port: 'out', to: 'g', max: null },
      { from: 'g', port: 'pass', to: 'y', max: null },
      { from: 'g', port: 'warn', to: 'a', max: 2 },
      { from: 'g', port: 'spent', to: 's', max: null },
      { from: 'y', port: 'yes', to: 's', max: null },
    ]

    expect(findDraftingAgent({ blocks, lines }, 'y')).toBe(agent)
  })

  it('finds none when drafting again would post or send something again on the way', () => {
    const through = [
      { from: 'a', port: 'out', to: 's', max: null },
      { from: 's', port: 'out', to: 'y', max: null },
    ]
    const beside = [
      { from: 'a', port: 'out', to: 'y', max: null },
      { from: 'a', port: 'out', to: 's', max: null },
    ]

    const afterIf = [
      { from: 'a', port: 'out', to: 'c', max: null },
      { from: 'c', port: 'yes', to: 's', max: null },
      { from: 'c', port: 'no', to: 'y', max: null },
      { from: 's', port: 'out', to: 'y', max: null },
    ]
    const condition = { id: 'c', type: 'condition', title: 'Is it long?', ref: 'long', values: {} }

    expect(findDraftingAgent({ blocks, lines: through }, 'y')).toBeNull()
    expect(findDraftingAgent({ blocks, lines: beside }, 'y')).toBeNull()
    expect(findDraftingAgent({ blocks: [...blocks, condition], lines: afterIf }, 'y')).toBeNull()
  })

  it('finds it when an If or the tries of a guard lead to the yes, whatever their other ways do', () => {
    const condition = { id: 'c', type: 'condition', title: 'Is it long?', ref: 'long', values: {} }
    const branches = [
      { from: 'a', port: 'out', to: 'c', max: null },
      { from: 'c', port: 'yes', to: 'y', max: null },
      { from: 'c', port: 'no', to: 's', max: null },
    ]
    const afterTries = [
      { from: 'a', port: 'out', to: 'g', max: null },
      { from: 'g', port: 'warn', to: 'a', max: 2 },
      { from: 'g', port: 'pass', to: 's', max: null },
      { from: 'g', port: 'spent', to: 'y', max: null },
    ]

    expect(findDraftingAgent({ blocks: [...blocks, condition], lines: branches }, 'y')).toBe(agent)
    expect(findDraftingAgent({ blocks, lines: afterTries }, 'y')).toBe(agent)
  })

  it('finds none when the agent does not lead to the yes', () => {
    expect(findDraftingAgent({ blocks, lines: [] }, 'y')).toBeNull()
  })
})

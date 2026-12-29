import { describe, it, expect } from 'vitest'
import { findFlowProblem, parseFlowGraph } from './graph.js'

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
    [{ blocks: Array(31).fill(TRIAGE), lines: [] }, 'A flow can have up to 30 blocks.'],
    [{ blocks: [], lines: Array(61).fill(LINES[0]) }, 'A flow can have up to 60 lines.'],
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
    [{ from: 'c', port: 'no', to: 'b', max: 6 }, 'A line that goes back can do it between 1 and 5 times.'],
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
    const label = { id: 'l', type: 'gmail_label', title: 'Label it', ref: 'label', values: { label: 'Soporti/Duda' } }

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

  it('asks for a yes before an email that sends what an earlier block wrote', () => {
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
      '"Send it" sends an email with what earlier blocks wrote, so it needs an Ask for a yes before it, or to leave a draft.'

    expect(findFlowProblem({ blocks, lines: straight })).toBe(problem)
    expect(findFlowProblem({ blocks, lines: throughNo })).toBe(problem)
    expect(findFlowProblem({ blocks, lines: straight }, { testing: true })).toBeNull()
    expect(findFlowProblem({ blocks, lines: throughYes })).toBeNull()
    expect(findFlowProblem({ blocks: [emails, agent, thanks], lines: straight })).toBeNull()
    expect(
      findFlowProblem({
        blocks: [emails, agent, { ...send, values: { how: 'draft', text: '@draft.answer' } }],
        lines: straight,
      })
    ).toBeNull()
  })
})

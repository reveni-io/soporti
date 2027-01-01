import { describe, it, expect } from 'vitest'
import {
  canConnect,
  paletteFromDrop,
  connectLine,
  createBlock,
  dropLooseLines,
  linesOutOf,
  nextTargets,
  portsOf,
  toEdge,
  toGraph,
  toNode,
  withTries,
} from './flow-graph.js'

describe('toGraph', () => {
  it('turns the canvas back into blocks with rounded positions and lines', () => {
    const agent = { id: 'b', type: 'agent', title: 'Agent', ref: 'agent', x: 328, y: 200, values: {} }
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]
    const node = { ...toNode(agent), position: { x: 330.6, y: 199.2 } }
    const edges = forward.map(toEdge)

    expect(toGraph([node], edges)).toEqual({ blocks: [{ ...agent, x: 331, y: 199 }], lines: forward })
  })
})

describe('toEdge', () => {
  it('draws a line that goes back with how many times it can', () => {
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]

    expect(toEdge({ from: 'c', port: 'no', to: 'b', max: 2 })).toMatchObject({
      id: 'c no b',
      source: 'c',
      sourceHandle: 'no',
      target: 'b',
      label: 'Back, up to 2 times',
      className: 'flows__line flows__line--back',
    })
    expect(toEdge({ from: 'c', port: 'no', to: 'b', max: 1 }).label).toBe('Back, up to 1 time')
    expect(toEdge(forward[0])).toMatchObject({ label: '', className: 'flows__line' })
  })
})

describe('createBlock', () => {
  it('names a new block after its type, with a free id and reference, right of the others', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const agent = { id: 'b', type: 'agent', title: 'Agent', ref: 'agent', x: 328, y: 200, values: {} }

    expect(createBlock('agent', { blocks: [start, agent], lines: [] })).toEqual({
      id: 'b2',
      type: 'agent',
      title: 'Agent',
      ref: 'agent2',
      x: 608,
      y: 200,
      values: { prompt: '', outputs: ['answer'] },
    })
    expect(createBlock('schedule', { blocks: [], lines: [] })).toMatchObject({
      id: 'b',
      ref: 'run',
      x: 48,
      values: { timezone: expect.any(String) },
    })
  })

  it('puts a block added from a way out right of the block it comes from', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const graph = { blocks: [start, check], lines: [] }

    expect(createBlock('slack_message', graph, { from: 'c', port: 'yes' })).toMatchObject({ x: 888, y: 80 })
    expect(createBlock('zendesk_note', graph, { from: 'c', port: 'no' })).toMatchObject({ x: 888, y: 320 })
    expect(createBlock('agent', graph, { from: 'a', port: 'out' })).toMatchObject({ x: 328, y: 200 })
  })

  it('starts an agent added after a block with the main field of the nearest block before that gives one', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const agent = { id: 'b', type: 'agent', title: 'Agent', ref: 'agent', x: 328, y: 200, values: {} }
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const triage = { ...agent, values: { outputs: ['urgency'] } }
    const graph = {
      blocks: [start, triage, check],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'c', port: 'no', to: 'b', max: 2 },
        { from: 'b', port: 'out', to: 'c', max: null },
      ],
    }

    expect(createBlock('agent', graph, { from: 'a', port: 'out' }).values.prompt).toBe('@ticket.body')
    expect(createBlock('agent', graph, { from: 'b', port: 'out' }).values.prompt).toBe('@agent.urgency')
    expect(createBlock('agent', graph, { from: 'c', port: 'yes' }).values.prompt).toBe('@agent.urgency')
    expect(createBlock('agent', { blocks: [check], lines: [] }, { from: 'c', port: 'yes' }).values.prompt).toBe('')
  })
})

describe('connectLine', () => {
  it('lets a line that goes back do it twice unless told otherwise', () => {
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]

    expect(connectLine(forward, { source: 'c', sourceHandle: 'no', target: 'b' })).toEqual({
      from: 'c',
      port: 'no',
      to: 'b',
      max: 2,
    })
  })

  it('leaves a line forward, and the way out after the tries, without a limit', () => {
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]

    expect(connectLine(forward, { source: 'c', sourceHandle: 'yes', target: 'd' }).max).toBeNull()
    expect(connectLine(forward, { source: 'c', sourceHandle: 'spent', target: 'a' }).max).toBeNull()
  })
})

describe('paletteFromDrop', () => {
  it('opens the palette from the port a line was dragged out of and dropped on empty canvas', () => {
    const fromNode = { id: 'b' }

    expect(paletteFromDrop({ toNode: null, fromNode, fromHandle: { id: 'out', type: 'source' } })).toEqual({
      from: 'b',
      port: 'out',
    })
  })

  it('opens nothing for a line dropped on a block or dragged out of an entry dot', () => {
    const fromNode = { id: 'b' }

    expect(paletteFromDrop({ toNode: { id: 'c' }, fromNode, fromHandle: { id: 'out', type: 'source' } })).toBeNull()
    expect(paletteFromDrop({ toNode: null, fromNode, fromHandle: { id: 'in', type: 'target' } })).toBeNull()
    expect(paletteFromDrop({ toNode: null, fromNode, fromHandle: null })).toBeNull()
  })
})

describe('canConnect', () => {
  it('joins two different blocks once, never into the start', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const agent = { id: 'b', type: 'agent', title: 'Agent', ref: 'agent', x: 328, y: 200, values: {} }
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]
    const nodes = [start, agent, check].map(toNode)

    expect(canConnect(nodes, forward, { source: 'c', sourceHandle: 'yes', target: 'b' })).toBe(true)
    expect(canConnect(nodes, forward, { source: 'a', sourceHandle: 'out', target: 'b' })).toBe(false)
    expect(canConnect(nodes, forward, { source: 'b', sourceHandle: 'out', target: 'b' })).toBe(false)
    expect(canConnect(nodes, forward, { source: 'c', sourceHandle: 'no', target: 'a' })).toBe(false)
    expect(canConnect(nodes, forward, { source: 'c', sourceHandle: 'no', target: 'z' })).toBe(false)
  })

  it('lets the way out after the tries go only forward, as the server asks', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const agent = { id: 'b', type: 'agent', title: 'Agent', ref: 'agent', x: 328, y: 200, values: {} }
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]
    const nodes = [start, agent, check].map(toNode)
    const lines = [...forward, { from: 'c', port: 'no', to: 'b', max: 3 }]
    const withNext = [...nodes, toNode({ ...agent, id: 'd' })]

    expect(canConnect(withNext, lines, { source: 'c', sourceHandle: 'spent', target: 'b' })).toBe(false)
    expect(canConnect(withNext, lines, { source: 'c', sourceHandle: 'spent', target: 'd' })).toBe(true)
  })
})

describe('nextTargets', () => {
  it('offers the blocks a new line from the chosen port can go to, and none without a port', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const agent = { id: 'b', type: 'agent', title: 'Agent', ref: 'agent', x: 328, y: 200, values: {} }
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]
    const nodes = [start, agent, check].map(toNode)

    expect(nextTargets(nodes, forward, { from: 'c', port: 'yes' })).toEqual([agent])
    expect(nextTargets(nodes, forward, { from: null, port: null })).toEqual([])
    expect(nextTargets(nodes, forward, null)).toEqual([])
  })
})

describe('linesOutOf', () => {
  it('groups the lines a block leaves by, with the title of where each goes', () => {
    const start = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
    const agent = { id: 'b', type: 'agent', title: 'Agent', ref: 'agent', x: 328, y: 200, values: {} }
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]
    const back = { from: 'c', port: 'no', to: 'b', max: 3 }
    const graph = { blocks: [start, agent, check], lines: [...forward, back] }

    expect(linesOutOf(check, graph)).toEqual({
      ports: [
        { id: 'yes', label: 'Yes', leaving: [] },
        { id: 'no', label: 'No', leaving: [{ line: back, title: 'Agent' }] },
      ],
      back,
      spent: { id: 'spent', label: 'After 3', leaving: [] },
    })
    expect(linesOutOf(agent, graph)).toEqual({
      ports: [{ id: 'out', label: '', leaving: [{ line: forward[1], title: 'Holds?' }] }],
      back: null,
      spent: null,
    })
  })
})

describe('portsOf', () => {
  it('labels the ways out of a block that decides', () => {
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]

    expect(portsOf(check, { lines: forward, isSelected: true })).toEqual([
      { id: 'yes', label: 'Yes' },
      { id: 'no', label: 'No' },
    ])
  })

  it('shows the way out after the tries only when the block is picked or something is joined to it', () => {
    const check = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]
    const lines = [...forward, { from: 'c', port: 'no', to: 'b', max: 3 }]
    const spent = { id: 'spent', label: 'After 3' }

    expect(portsOf(check, { lines, isSelected: false })).not.toContainEqual(spent)
    expect(portsOf(check, { lines, isSelected: true })).toContainEqual(spent)
    expect(
      portsOf(check, { lines: [...lines, { from: 'c', port: 'spent', to: 'a', max: null }], isSelected: false })
    ).toContainEqual(spent)
  })
})

describe('dropLooseLines', () => {
  it('drops the way out after the tries once nothing goes back from that block', () => {
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]
    const ahead = toEdge(forward[1])
    const spent = toEdge({ from: 'c', port: 'spent', to: 'a', max: null })
    const back = toEdge({ from: 'c', port: 'no', to: 'b', max: 2 })

    expect(dropLooseLines([ahead, back, spent])).toEqual([ahead, back, spent])
    expect(dropLooseLines([ahead, spent])).toEqual([ahead])
  })

  it('drops a line back, and its way out, once the line it closed a loop with is gone', () => {
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]
    const first = toEdge(forward[0])
    const spent = toEdge({ from: 'c', port: 'spent', to: 'a', max: null })
    const back = toEdge({ from: 'c', port: 'no', to: 'b', max: 2 })

    expect(dropLooseLines([first, back, spent])).toEqual([first])
  })

  it('drops a line back whose loop only closed through a way out it drops too', () => {
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]
    const first = toEdge(forward[0])
    const back = toEdge({ from: 'c', port: 'no', to: 'b', max: 2 })
    const spent = toEdge({ from: 'c', port: 'spent', to: 'd', max: null })
    const backFromD = toEdge({ from: 'd', port: 'out', to: 'c', max: 2 })

    expect(dropLooseLines([first, back, spent, backFromD])).toEqual([first])
  })
})

describe('withTries', () => {
  it('changes how many times the lines of one block go back', () => {
    const forward = [
      { from: 'a', port: 'out', to: 'b', max: null },
      { from: 'b', port: 'out', to: 'c', max: null },
    ]
    const ahead = toEdge(forward[1])
    const back = toEdge({ from: 'c', port: 'no', to: 'b', max: 2 })
    const other = toEdge({ from: 'd', port: 'no', to: 'b', max: 2 })

    const [kept, changed, untouched] = withTries([ahead, back, other], 'c', 5)

    expect(kept).toBe(ahead)
    expect(changed.data.line).toEqual({ from: 'c', port: 'no', to: 'b', max: 5 })
    expect(changed.label).toBe('Back, up to 5 times')
    expect(untouched).toBe(other)
  })
})

import { describe, it, expect } from 'vitest'
import {
  canConnect,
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

const START = { id: 'a', type: 'zendesk_tickets', title: 'New tickets', ref: 'ticket', x: 48, y: 200, values: {} }
const AGENT = { id: 'b', type: 'agent', title: 'Agent', ref: 'agent', x: 328, y: 200, values: {} }
const CHECK = { id: 'c', type: 'condition', title: 'Holds?', ref: 'check', x: 608, y: 200, values: {} }
const FORWARD = [
  { from: 'a', port: 'out', to: 'b', max: null },
  { from: 'b', port: 'out', to: 'c', max: null },
]

describe('toGraph', () => {
  it('turns the canvas back into blocks with rounded positions and lines', () => {
    const node = { ...toNode(AGENT), position: { x: 330.6, y: 199.2 } }
    const edges = FORWARD.map(toEdge)

    expect(toGraph([node], edges)).toEqual({ blocks: [{ ...AGENT, x: 331, y: 199 }], lines: FORWARD })
  })
})

describe('toEdge', () => {
  it('draws a line that goes back with how many times it can', () => {
    expect(toEdge({ from: 'c', port: 'no', to: 'b', max: 2 })).toMatchObject({
      id: 'c no b',
      source: 'c',
      sourceHandle: 'no',
      target: 'b',
      label: 'Back, up to 2 times',
      className: 'flow-line flow-line--back',
    })
    expect(toEdge({ from: 'c', port: 'no', to: 'b', max: 1 }).label).toBe('Back, up to 1 time')
    expect(toEdge(FORWARD[0])).toMatchObject({ label: '', className: 'flow-line' })
  })
})

describe('createBlock', () => {
  it('names a new block after its type, with a free id and reference, right of the others', () => {
    expect(createBlock('agent', { blocks: [START, AGENT], lines: [] })).toEqual({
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
    const graph = { blocks: [START, CHECK], lines: [] }

    expect(createBlock('slack_message', graph, { from: 'c', port: 'yes' })).toMatchObject({ x: 888, y: 80 })
    expect(createBlock('zendesk_note', graph, { from: 'c', port: 'no' })).toMatchObject({ x: 888, y: 320 })
    expect(createBlock('agent', graph, { from: 'a', port: 'out' })).toMatchObject({ x: 328, y: 200 })
  })

  it('starts an agent added after a block with the main field of the nearest block before that gives one', () => {
    const triage = { ...AGENT, values: { outputs: ['urgency'] } }
    const graph = {
      blocks: [START, triage, CHECK],
      lines: [
        { from: 'a', port: 'out', to: 'b', max: null },
        { from: 'c', port: 'no', to: 'b', max: 2 },
        { from: 'b', port: 'out', to: 'c', max: null },
      ],
    }

    expect(createBlock('agent', graph, { from: 'a', port: 'out' }).values.prompt).toBe('@ticket.body')
    expect(createBlock('agent', graph, { from: 'b', port: 'out' }).values.prompt).toBe('@agent.urgency')
    expect(createBlock('agent', graph, { from: 'c', port: 'yes' }).values.prompt).toBe('@agent.urgency')
    expect(createBlock('agent', { blocks: [CHECK], lines: [] }, { from: 'c', port: 'yes' }).values.prompt).toBe('')
  })
})

describe('connectLine', () => {
  it('lets a line that goes back do it twice unless told otherwise', () => {
    expect(connectLine(FORWARD, { source: 'c', sourceHandle: 'no', target: 'b' })).toEqual({
      from: 'c',
      port: 'no',
      to: 'b',
      max: 2,
    })
  })

  it('leaves a line forward, and the way out after the tries, without a limit', () => {
    expect(connectLine(FORWARD, { source: 'c', sourceHandle: 'yes', target: 'd' }).max).toBeNull()
    expect(connectLine(FORWARD, { source: 'c', sourceHandle: 'spent', target: 'a' }).max).toBeNull()
  })
})

describe('canConnect', () => {
  const nodes = [START, AGENT, CHECK].map(toNode)

  it('joins two different blocks once, never into the start', () => {
    expect(canConnect(nodes, FORWARD, { source: 'c', sourceHandle: 'yes', target: 'b' })).toBe(true)
    expect(canConnect(nodes, FORWARD, { source: 'a', sourceHandle: 'out', target: 'b' })).toBe(false)
    expect(canConnect(nodes, FORWARD, { source: 'b', sourceHandle: 'out', target: 'b' })).toBe(false)
    expect(canConnect(nodes, FORWARD, { source: 'c', sourceHandle: 'no', target: 'a' })).toBe(false)
    expect(canConnect(nodes, FORWARD, { source: 'c', sourceHandle: 'no', target: 'z' })).toBe(false)
  })

  it('lets the way out after the tries go only forward, as the server asks', () => {
    const lines = [...FORWARD, { from: 'c', port: 'no', to: 'b', max: 3 }]
    const withNext = [...nodes, toNode({ ...AGENT, id: 'd' })]

    expect(canConnect(withNext, lines, { source: 'c', sourceHandle: 'spent', target: 'b' })).toBe(false)
    expect(canConnect(withNext, lines, { source: 'c', sourceHandle: 'spent', target: 'd' })).toBe(true)
  })
})

describe('nextTargets', () => {
  it('offers the blocks a new line from the chosen port can go to, and none without a port', () => {
    const nodes = [START, AGENT, CHECK].map(toNode)

    expect(nextTargets(nodes, FORWARD, { from: 'c', port: 'yes' })).toEqual([AGENT])
    expect(nextTargets(nodes, FORWARD, { from: null, port: null })).toEqual([])
    expect(nextTargets(nodes, FORWARD, null)).toEqual([])
  })
})

describe('linesOutOf', () => {
  it('groups the lines a block leaves by, with the title of where each goes', () => {
    const back = { from: 'c', port: 'no', to: 'b', max: 3 }
    const graph = { blocks: [START, AGENT, CHECK], lines: [...FORWARD, back] }

    expect(linesOutOf(CHECK, graph)).toEqual({
      ports: [
        { id: 'yes', label: 'Yes', leaving: [] },
        { id: 'no', label: 'No', leaving: [{ line: back, title: 'Agent' }] },
      ],
      back,
      spent: { id: 'spent', label: 'After 3', leaving: [] },
    })
    expect(linesOutOf(AGENT, graph)).toEqual({
      ports: [{ id: 'out', label: '', leaving: [{ line: FORWARD[1], title: 'Holds?' }] }],
      back: null,
      spent: null,
    })
  })
})

describe('portsOf', () => {
  const lines = [...FORWARD, { from: 'c', port: 'no', to: 'b', max: 3 }]

  it('labels the ways out of a block that decides', () => {
    expect(portsOf(CHECK, { lines: FORWARD, isSelected: true })).toEqual([
      { id: 'yes', label: 'Yes' },
      { id: 'no', label: 'No' },
    ])
  })

  it('shows the way out after the tries only when the block is picked or something is joined to it', () => {
    const spent = { id: 'spent', label: 'After 3' }

    expect(portsOf(CHECK, { lines, isSelected: false })).not.toContainEqual(spent)
    expect(portsOf(CHECK, { lines, isSelected: true })).toContainEqual(spent)
    expect(
      portsOf(CHECK, { lines: [...lines, { from: 'c', port: 'spent', to: 'a', max: null }], isSelected: false })
    ).toContainEqual(spent)
  })
})

describe('dropLooseLines', () => {
  it('drops the way out after the tries once nothing goes back from that block', () => {
    const forward = toEdge(FORWARD[1])
    const spent = toEdge({ from: 'c', port: 'spent', to: 'a', max: null })
    const back = toEdge({ from: 'c', port: 'no', to: 'b', max: 2 })

    expect(dropLooseLines([forward, back, spent])).toEqual([forward, back, spent])
    expect(dropLooseLines([forward, spent])).toEqual([forward])
  })

  it('drops a line back, and its way out, once the line it closed a loop with is gone', () => {
    const first = toEdge(FORWARD[0])
    const spent = toEdge({ from: 'c', port: 'spent', to: 'a', max: null })
    const back = toEdge({ from: 'c', port: 'no', to: 'b', max: 2 })

    expect(dropLooseLines([first, back, spent])).toEqual([first])
  })

  it('drops a line back whose loop only closed through a way out it drops too', () => {
    const first = toEdge(FORWARD[0])
    const back = toEdge({ from: 'c', port: 'no', to: 'b', max: 2 })
    const spent = toEdge({ from: 'c', port: 'spent', to: 'd', max: null })
    const backFromD = toEdge({ from: 'd', port: 'out', to: 'c', max: 2 })

    expect(dropLooseLines([first, back, spent, backFromD])).toEqual([first])
  })
})

describe('withTries', () => {
  it('changes how many times the lines of one block go back', () => {
    const forward = toEdge(FORWARD[1])
    const back = toEdge({ from: 'c', port: 'no', to: 'b', max: 2 })
    const other = toEdge({ from: 'd', port: 'no', to: 'b', max: 2 })

    const [kept, changed, untouched] = withTries([forward, back, other], 'c', 5)

    expect(kept).toBe(forward)
    expect(changed.data.line).toEqual({ from: 'c', port: 'no', to: 'b', max: 5 })
    expect(changed.label).toBe('Back, up to 5 times')
    expect(untouched).toBe(other)
  })
})

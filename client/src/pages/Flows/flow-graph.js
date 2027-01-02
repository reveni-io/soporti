import {
  FLOW_CANVAS_COLUMN_WIDTH,
  FLOW_CANVAS_FIRST_X,
  FLOW_CANVAS_FIRST_Y,
  FLOW_DEFAULT_TRIES,
  FLOW_MAX_LINES,
  FLOW_NODE_TYPE,
  FLOW_NO_PORT,
  FLOW_PASS_PORT,
  FLOW_SPENT_PORT,
  FLOW_WARN_PORT,
  FLOW_YES_PORT,
} from '../../constants.js'
import { BLOCK_TYPES, isStartBlock } from './block-catalog.js'
import { dataBefore, initialValues } from './block-fields.js'

const ROW_HEIGHT = 120

const PORT_ROWS = {
  [FLOW_YES_PORT]: -1,
  [FLOW_NO_PORT]: 1,
  [FLOW_PASS_PORT]: -1,
  [FLOW_WARN_PORT]: 1,
  [FLOW_SPENT_PORT]: 2,
}

const BLOCK_ID_BASE = 'b'

const OUTPUT_HANDLE = 'source'

const PORT_LABELS = {
  [FLOW_YES_PORT]: 'Yes',
  [FLOW_NO_PORT]: 'No',
  [FLOW_PASS_PORT]: 'Passes',
  [FLOW_WARN_PORT]: 'Warns',
}

const ONE_TIME = '1 time'
const TIMES = 'times'
const UP_TO = 'up to'
const BACK_LINE_PREFIX = 'Back, '
const SPENT_PORT_PREFIX = 'After '

const LINE_CLASS = 'flows__line'
const BACK_LINE_CLASS = 'flows__line flows__line--back'

function lineKey(line) {
  return `${line.from} ${line.port} ${line.to}`
}

export function countTimes(count) {
  return count === 1 ? ONE_TIME : `${count} ${TIMES}`
}

export function describeBackLimit(max) {
  return `${UP_TO} ${countTimes(max)}`
}

function backLineLabel(max) {
  return `${BACK_LINE_PREFIX}${describeBackLimit(max)}`
}

function spentPortLabel(max) {
  return `${SPENT_PORT_PREFIX}${max}`
}

export function toNode(block) {
  return { id: block.id, type: FLOW_NODE_TYPE, position: { x: block.x, y: block.y }, data: { block } }
}

export function toEdge(line) {
  return {
    id: lineKey(line),
    source: line.from,
    sourceHandle: line.port,
    target: line.to,
    label: line.max ? backLineLabel(line.max) : '',
    className: line.max ? BACK_LINE_CLASS : LINE_CLASS,
    data: { line },
  }
}

export function toGraph(nodes, edges) {
  return {
    blocks: nodes.map(node => {
      return { ...node.data.block, x: Math.round(node.position.x), y: Math.round(node.position.y) }
    }),
    lines: edges.map(edge => edge.data.line),
  }
}

function nextFree(base, taken) {
  let count = 1
  let candidate = base

  while (taken.has(candidate)) {
    count += 1
    candidate = `${base}${count}`
  }

  return candidate
}

function placeNew(blocks, { source, port }) {
  if (source) return { x: source.x + FLOW_CANVAS_COLUMN_WIDTH, y: source.y + (PORT_ROWS[port] ?? 0) * ROW_HEIGHT }

  return {
    x:
      Math.max(FLOW_CANVAS_FIRST_X - FLOW_CANVAS_COLUMN_WIDTH, ...blocks.map(block => block.x)) +
      FLOW_CANVAS_COLUMN_WIDTH,
    y: FLOW_CANVAS_FIRST_Y,
  }
}

export function createBlock(type, graph, after = null, usedIds = []) {
  const definition = BLOCK_TYPES[type]
  const { blocks } = graph
  const source = (after && blocks.find(block => block.id === after.from)) ?? null

  return {
    id: nextFree(BLOCK_ID_BASE, new Set([...usedIds, ...blocks.map(block => block.id)])),
    type,
    title: definition.name,
    ref: nextFree(definition.ref, new Set(blocks.map(block => block.ref))),
    ...placeNew(blocks, { source, port: after?.port }),
    values: initialValues(type, source ? dataBefore(source.id, graph) : ''),
  }
}

function goesBack(lines, line) {
  const forward = lines.filter(other => !other.max)
  const visited = new Set([line.to])
  const queue = [line.to]

  while (queue.length > 0) {
    const current = queue.shift()

    if (current === line.from) return true

    const following = forward.filter(other => other.from === current && !visited.has(other.to))

    following.forEach(other => visited.add(other.to))
    queue.push(...following.map(other => other.to))
  }

  return false
}

function backLimitOf(lines, blockId) {
  return lines.find(other => other.from === blockId && other.max)?.max ?? FLOW_DEFAULT_TRIES
}

export function connectLine(lines, { source, sourceHandle, target }) {
  const line = { from: source, port: sourceHandle, to: target, max: null }

  if (line.port === FLOW_SPENT_PORT || !goesBack(lines, line)) return line

  return { ...line, max: backLimitOf(lines, line.from) }
}

export function canConnect(nodes, lines, { source, sourceHandle, target }) {
  const targetNode = nodes.find(node => node.id === target)
  const key = lineKey({ from: source, port: sourceHandle, to: target })

  if (lines.length >= FLOW_MAX_LINES) return false
  if (source === target || !targetNode || isStartBlock(targetNode.data.block)) return false
  if (sourceHandle === FLOW_SPENT_PORT && goesBack(lines, { from: source, to: target })) return false

  return !lines.some(line => lineKey(line) === key)
}

export function paletteFromDrop({ toNode, fromNode, fromHandle }) {
  if (toNode || fromHandle?.type !== OUTPUT_HANDLE) return null

  return { from: fromNode.id, port: fromHandle.id }
}

export function nextTargets(nodes, lines, palette) {
  if (!palette?.from) return []

  return nodes
    .filter(node => canConnect(nodes, lines, { source: palette.from, sourceHandle: palette.port, target: node.id }))
    .map(node => node.data.block)
}

export function portKey(blockId, port) {
  return `${blockId}:${port}`
}

export function portsOf(block, { lines, isSelected }) {
  const ports = BLOCK_TYPES[block.type].ports.map(port => ({ id: port, label: PORT_LABELS[port] ?? '' }))
  const back = lines.find(line => line.from === block.id && line.max)
  const hasSpentLine = lines.some(line => line.from === block.id && line.port === FLOW_SPENT_PORT)

  if (!back || !(isSelected || hasSpentLine)) return ports

  return [...ports, { id: FLOW_SPENT_PORT, label: spentPortLabel(back.max) }]
}

function withTitles(lines, blocks) {
  return lines.map(line => ({ line, title: blocks.find(other => other.id === line.to)?.title ?? line.to }))
}

export function linesOutOf(block, graph) {
  const leaving = withTitles(
    graph.lines.filter(line => line.from === block.id),
    graph.blocks
  )
  const ports = portsOf(block, { lines: graph.lines, isSelected: true }).map(port => {
    return { ...port, leaving: leaving.filter(({ line }) => line.port === port.id) }
  })

  return {
    ports: ports.filter(port => port.id !== FLOW_SPENT_PORT),
    back: leaving.find(({ line }) => line.max)?.line ?? null,
    spent: ports.find(port => port.id === FLOW_SPENT_PORT) ?? null,
  }
}

function markNodes(nodes, { lines, marks }) {
  return nodes.map(node => {
    const ports = portsOf(node.data.block, { lines, isSelected: Boolean(node.selected) })

    return { ...node, data: { ...node.data, ports, mark: marks?.blocks[node.id] ?? null } }
  })
}

function markEdges(edges, marks) {
  return edges.map(edge => ({ ...edge, animated: Boolean(marks?.ports.has(portKey(edge.source, edge.sourceHandle))) }))
}

export function markGraph(nodes, edges, marks) {
  const lines = edges.map(edge => edge.data.line)

  return { nodes: markNodes(nodes, { lines, marks }), edges: markEdges(edges, marks) }
}

export function drawRun(graph, marks) {
  return markGraph(graph.blocks.map(toNode), graph.lines.map(toEdge), marks)
}

function dropLooseOnce(edges) {
  const lines = edges.map(edge => edge.data.line)
  const kept = edges.filter(edge => !edge.data.line.max || goesBack(lines, edge.data.line))
  const goingBack = new Set(kept.filter(edge => edge.data.line.max).map(edge => edge.source))

  return kept.filter(edge => edge.sourceHandle !== FLOW_SPENT_PORT || goingBack.has(edge.source))
}

export function dropLooseLines(edges) {
  const kept = dropLooseOnce(edges)

  return kept.length === edges.length ? kept : dropLooseLines(kept)
}

export function withTries(edges, blockId, max) {
  return edges.map(edge => {
    if (edge.source !== blockId || !edge.data.line.max) return edge

    return toEdge({ ...edge.data.line, max })
  })
}

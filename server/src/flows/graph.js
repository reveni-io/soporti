import {
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_BOT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_DECIDE_KIND,
  FLOW_GMAIL_REPLY_BLOCK,
  FLOW_GMAIL_SEND,
  FLOW_GUARD_BLOCK,
  FLOW_MAX_BLOCKS,
  FLOW_MAX_LINES,
  FLOW_MAX_LOOP_TIMES,
  FLOW_NAME_RE,
  FLOW_REFERENCE_SEPARATOR,
  FLOW_REFERENCE_SIGN,
  FLOW_WHOLE_REFERENCE_RE,
  FLOW_SPENT_PORT,
  FLOW_START_KIND,
  FLOW_THINK_KIND,
  FLOW_YES_PORT,
} from '../constants.js'
import { findBlock, findMissingValue, parseBlockValues } from './blocks.js'
import { listReferences, usesReferences } from './references.js'

const FLOW_BLOCK_TITLE_MAX_LENGTH = 80
const BLOCK_ID_MAX_LENGTH = 12
const BLOCK_ID_RE = new RegExp(`^[a-z0-9]{1,${BLOCK_ID_MAX_LENGTH}}$`)

const MODEL_BLOCK_TYPES = new Set([FLOW_AGENT_BLOCK, FLOW_BOT_BLOCK])
const WRITER_BLOCK_TYPES = new Set([...MODEL_BLOCK_TYPES, FLOW_GUARD_BLOCK])
const QUIET_KINDS = new Set([FLOW_THINK_KIND, FLOW_DECIDE_KIND])

const ECHOED_FIELD = 'text'

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSpent(line) {
  return line.port === FLOW_SPENT_PORT
}

function spentGoesBack(title) {
  return `The way out of "${title}" after its tries cannot go back.`
}

function reservedRef(ref, title) {
  return `"${ref}" cannot be the short name of "${title}": Soporti uses that word itself. Pick another.`
}

export function isStart(block) {
  return findBlock(block.type).kind === FLOW_START_KIND
}

function parseBlockShape(raw) {
  if (!isObject(raw)) return { error: 'Every block must be an object.' }
  if (typeof raw.id !== 'string' || !BLOCK_ID_RE.test(raw.id)) {
    return { error: `Every block needs an id of up to ${BLOCK_ID_MAX_LENGTH} lowercase letters or digits.` }
  }
  if (!findBlock(raw.type)) return { error: `There is no block of type "${raw.type}".` }

  const title = typeof raw.title === 'string' ? raw.title.trim() : ''

  if (!title || title.length > FLOW_BLOCK_TITLE_MAX_LENGTH) {
    return { error: `Every block needs a name of up to ${FLOW_BLOCK_TITLE_MAX_LENGTH} characters.` }
  }
  if (typeof raw.ref !== 'string' || !FLOW_NAME_RE.test(raw.ref)) {
    return { error: `The short name of "${title}" must use lowercase letters, digits and underscores.` }
  }
  if (Object.hasOwn(Object.prototype, raw.ref)) return { error: reservedRef(raw.ref, title) }
  if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return { error: `"${title}" needs a place on the canvas.` }

  return { value: { id: raw.id, type: raw.type, title, ref: raw.ref, x: raw.x, y: raw.y } }
}

function parseBlock(raw) {
  const shape = parseBlockShape(raw)

  if (shape.error) return shape

  const values = parseBlockValues(shape.value, raw.values)

  if (values.error) return values

  return { value: { ...shape.value, values: values.value } }
}

function parseMax(max) {
  if (max === undefined || max === null || max === 0) return { value: null }
  if (!Number.isInteger(max) || max < 1 || max > FLOW_MAX_LOOP_TIMES) {
    return { error: `A line that goes back can do it between 1 and ${FLOW_MAX_LOOP_TIMES} times.` }
  }

  return { value: max }
}

function parseLine(raw, blocksById) {
  if (!isObject(raw)) return { error: 'Every line must be an object.' }

  const from = blocksById.get(raw.from)
  const to = blocksById.get(raw.to)

  if (!from || !to) return { error: 'Every line must join two blocks of the flow.' }
  if (from === to) return { error: `A line cannot join "${from.title}" to itself.` }
  if (isStart(to)) return { error: `No line can lead into "${to.title}": it starts the flow.` }
  if (!isSpent(raw) && !findBlock(from.type).ports.includes(raw.port)) {
    return { error: `"${from.title}" has no way out called "${raw.port}".` }
  }

  const max = parseMax(raw.max)

  if (max.error) return max
  if (isSpent(raw) && max.value) return { error: spentGoesBack(from.title) }

  return { value: { from: from.id, port: raw.port, to: to.id, max: max.value } }
}

function parseList(raws, parse) {
  const parsed = []

  for (const raw of raws) {
    const result = parse(raw)

    if (result.error) return result

    parsed.push(result.value)
  }

  return { value: parsed }
}

function findRepeated(values) {
  return values.find((value, index) => values.indexOf(value) !== index)
}

function checkBlocks(blocks) {
  if (findRepeated(blocks.map(block => block.id))) return 'Two blocks have the same id.'

  const repeatedRef = findRepeated(blocks.map(block => block.ref))

  if (repeatedRef) return `Two blocks have the short name "${repeatedRef}".`
  if (blocks.filter(isStart).length > 1) return 'A flow can only have one block that starts it.'

  return null
}

function reaches(lines, start, goal) {
  const pending = [start]
  const seen = new Set()

  while (pending.length > 0) {
    const id = pending.pop()

    if (id === goal) return true
    if (seen.has(id)) continue

    seen.add(id)
    pending.push(...lines.filter(line => line.from === id).map(line => line.to))
  }

  return false
}

function describeLine(line, blocksById) {
  return `The line from "${blocksById.get(line.from).title}" to "${blocksById.get(line.to).title}"`
}

function findSpentProblem(line, { goesBack, lines, blocksById }) {
  const title = blocksById.get(line.from).title

  if (goesBack) return spentGoesBack(title)
  if (!lines.some(other => other.from === line.from && other.max)) {
    return `"${title}" has no line that goes back, so it cannot have a way out after its tries.`
  }

  return null
}

function findLineProblem(line, { forward, lines, blocksById }) {
  const goesBack = reaches(forward, line.to, line.from)

  if (isSpent(line)) return findSpentProblem(line, { goesBack, lines, blocksById })
  if (!line.max && goesBack) return `${describeLine(line, blocksById)} goes back: say how many times it can do it.`
  if (line.max && !goesBack) return `${describeLine(line, blocksById)} does not go back to an earlier block.`

  return null
}

function checkLines(lines, blocksById) {
  if (findRepeated(lines.map(line => `${line.from} ${line.port} ${line.to}`))) return 'Two lines join the same blocks.'

  const forward = lines.filter(line => !line.max)
  const spentFirst = [...lines.filter(isSpent), ...lines.filter(line => !isSpent(line))]

  for (const line of spentFirst) {
    const problem = findLineProblem(line, { forward, lines, blocksById })

    if (problem) return problem
  }

  return null
}

export function parseFlowGraph(graph) {
  if (!isObject(graph) || !Array.isArray(graph.blocks) || !Array.isArray(graph.lines)) {
    return { error: 'The flow needs a list of blocks and a list of lines.' }
  }
  if (graph.blocks.length > FLOW_MAX_BLOCKS) return { error: `A flow can have up to ${FLOW_MAX_BLOCKS} blocks.` }
  if (graph.lines.length > FLOW_MAX_LINES) return { error: `A flow can have up to ${FLOW_MAX_LINES} lines.` }

  const blocks = parseList(graph.blocks, parseBlock)

  if (blocks.error) return blocks

  const blockProblem = checkBlocks(blocks.value)

  if (blockProblem) return { error: blockProblem }

  const blocksById = new Map(blocks.value.map(block => [block.id, block]))
  const lines = parseList(graph.lines, raw => parseLine(raw, blocksById))

  if (lines.error) return lines

  const lineProblem = checkLines(lines.value, blocksById)

  if (lineProblem) return { error: lineProblem }

  return { value: { blocks: blocks.value, lines: lines.value } }
}

function findWrongStart(graph, start) {
  const block = graph.blocks.find(other => {
    const needed = findBlock(other.type).startsWith

    return needed && needed.type !== start.type
  })

  if (!block) return null

  return `"${block.title}" works on what started the flow, so the flow has to start with ${findBlock(block.type).startsWith.name}.`
}

function sendsWrittenText(block) {
  return (
    block.type === FLOW_GMAIL_REPLY_BLOCK && block.values.how === FLOW_GMAIL_SEND && usesReferences(block.values.text)
  )
}

function isApprovedBy(line, { blocksById, shows }) {
  const from = blocksById.get(line.from)

  return from.type === FLOW_APPROVAL_BLOCK && line.port === FLOW_YES_PORT && shows(from)
}

function reachFrom(graph, fromId, canLeave) {
  const reached = new Set([fromId])
  const queue = [fromId]

  while (queue.length > 0) {
    const from = queue.shift()
    const leaving = graph.lines.filter(line => line.from === from && canLeave(line))

    for (const line of leaving.filter(candidate => !reached.has(candidate.to))) {
      reached.add(line.to)
      queue.push(line.to)
    }
  }

  return reached
}

function referenceKey({ ref, field }) {
  return `${ref}${FLOW_REFERENCE_SEPARATOR}${field}`
}

function echoOf(approval) {
  return referenceKey({ ref: approval.ref, field: ECHOED_FIELD })
}

function listUsedReferences(graph, text) {
  const used = new Set(listReferences(text).map(referenceKey))
  const echoes = graph.blocks.filter(block => block.type === FLOW_APPROVAL_BLOCK)
  let found = echoes.filter(block => used.has(echoOf(block)))

  while (found.length > 0) {
    const next = found
      .flatMap(block => listReferences(block.values.text ?? ''))
      .map(referenceKey)
      .filter(reference => !used.has(reference))

    next.forEach(reference => used.add(reference))
    found = echoes.filter(block => next.includes(echoOf(block)))
  }

  return used
}

function writtenBy(used, writer) {
  return [...used].filter(reference => reference.startsWith(`${writer.ref}${FLOW_REFERENCE_SEPARATOR}`))
}

function showsAll(graph, written) {
  return function shows(approval) {
    const shown = listUsedReferences(graph, approval.values.text ?? '')

    return written.every(reference => shown.has(reference))
  }
}

function isSentUnapproved(graph, { send, start }) {
  const blocksById = new Map(graph.blocks.map(block => [block.id, block]))
  const used = listUsedReferences(graph, send.values.text)
  const writers = graph.blocks.filter(block => WRITER_BLOCK_TYPES.has(block.type) && writtenBy(used, block).length > 0)

  return [start, ...writers].some(writer => {
    const written = writer === start ? [] : writtenBy(used, writer)
    const approval = { blocksById, shows: showsAll(graph, written) }

    return reachFrom(graph, writer.id, line => !isApprovedBy(line, approval)).has(send.id)
  })
}

function findUnapprovedSend(graph, start) {
  const block = graph.blocks.find(send => sendsWrittenText(send) && isSentUnapproved(graph, { send, start }))

  if (!block) return null

  return `"${block.title}" sends what earlier blocks wrote, so it needs an Ask for a yes that shows what it sends, between them and it, or to leave a draft.`
}

function listSentBlocks(graph, send) {
  const used = listUsedReferences(graph, send.values.text)
  const echoed = graph.blocks.filter(block => block.type === FLOW_APPROVAL_BLOCK && used.has(echoOf(block)))

  return [send, ...echoed]
}

function listCheckedTexts(graph) {
  const conditions = graph.blocks
    .filter(block => block.type === FLOW_CONDITION_BLOCK)
    .map(block => ({ block, text: block.values.field ?? '' }))
  const sent = graph.blocks
    .filter(sendsWrittenText)
    .flatMap(send => listSentBlocks(graph, send))
    .map(block => ({ block, text: block.values.text ?? '' }))

  return [...conditions, ...sent]
}

function findUnknownReference(graph) {
  const refs = new Set(graph.blocks.map(block => block.ref))

  for (const { block, text } of listCheckedTexts(graph)) {
    const unknown = listReferences(text).find(({ ref }) => !refs.has(ref))

    if (unknown) return describeUnknownReference(block, unknown)
  }

  return null
}

function describeUnknownReference(block, unknown) {
  return `"${block.title}" uses ${FLOW_REFERENCE_SIGN}${referenceKey(unknown)}, but this flow has no block ${FLOW_REFERENCE_SIGN}${unknown.ref}. Point it at a block the flow has.`
}

export function findFlowProblem(graph, { isTesting = false } = {}) {
  const start = graph.blocks.find(isStart)

  if (!start) return 'Add a block that starts the flow.'

  const checked = isTesting ? graph.blocks.filter(block => block !== start) : graph.blocks
  const problem = checked.map(findMissingValue).find(Boolean) ?? findWrongStart(graph, start)

  if (problem || isTesting) return problem

  return findUnknownReference(graph) ?? findUnapprovedSend(graph, start)
}

function wholeReferenceOf(block) {
  const match = FLOW_WHOLE_REFERENCE_RE.exec(block?.values?.text?.trim() ?? '')

  return match ? { ref: match[1], field: match[2] } : null
}

export function findEditableField(graph, block) {
  const reference = wholeReferenceOf(block)
  const writer = reference ? graph.blocks.find(candidate => candidate.ref === reference.ref) : null

  return writer && findBlock(writer.type)?.kind === FLOW_THINK_KIND ? reference : null
}

export function findDraftingAgent(graph, blockId) {
  const reference = wholeReferenceOf(graph.blocks.find(candidate => candidate.id === blockId))

  if (!reference) return null

  const agent = graph.blocks.find(candidate => candidate.ref === reference.ref && candidate.type === FLOW_AGENT_BLOCK)

  if (!agent || !draftsStraightTo(graph, agent, blockId)) return null

  return agent
}

function kindOf(blocksById, blockId) {
  return findBlock(blocksById.get(blockId).type).kind
}

function runsAgainOnRedraft(line, { blocksById, leadsToYes }) {
  if (kindOf(blocksById, line.from) === FLOW_THINK_KIND) return !isSpent(line)

  return leadsToYes.has(line.to)
}

function draftsStraightTo(graph, agent, blockId) {
  const blocksById = new Map(graph.blocks.map(block => [block.id, block]))
  const backwards = { lines: graph.lines.map(line => ({ ...line, from: line.to, to: line.from })) }
  const leadsToYes = reachFrom(backwards, blockId, () => true)

  if (!leadsToYes.has(agent.id)) return false

  const reached = reachFrom(graph, agent.id, line => {
    return line.from !== blockId && runsAgainOnRedraft(line, { blocksById, leadsToYes })
  })
  const between = graph.blocks.filter(block => reached.has(block.id) && block.id !== blockId)

  return between.every(block => QUIET_KINDS.has(kindOf(blocksById, block.id)))
}

export function needsModel(graph) {
  return graph.blocks.some(block => MODEL_BLOCK_TYPES.has(block.type))
}

export function nextBlockTitles(graph, blockId) {
  const leaving = graph.lines.filter(line => line.from === blockId && line.port !== FLOW_SPENT_PORT)
  const targets = new Set(leaving.map(line => line.to))

  return graph.blocks.filter(block => targets.has(block.id)).map(block => block.title)
}

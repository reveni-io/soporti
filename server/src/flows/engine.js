import { Annotation, END, START, StateGraph } from '@langchain/langgraph'
import { FLOW_AGAIN_PORT, FLOW_RUN_FAILED, FLOW_RUN_STOPPED, FLOW_SPENT_PORT } from '../constants.js'
import { isStart } from './graph.js'

const RECURSION_MARGIN = 2
const QUEUED_BEFORE_START = -1
const NEVER_RAN = -1
const NODE_PREFIX = 'block-'
const CHANGES_KEY = '_changes'

const FLOW_STATE = Annotation.Root({
  outputs: Annotation({ reducer: mergeOutputs, default: () => ({}) }),
  tries: Annotation({ reducer: merge, default: () => ({}) }),
  next: Annotation({ reducer: merge, default: () => ({}) }),
  queuedAt: Annotation({ reducer: merge, default: () => ({}) }),
  ranAt: Annotation({ reducer: merge, default: () => ({}) }),
  steps: Annotation({ reducer: append, default: () => [] }),
  ending: Annotation({ reducer: keepFirst, default: () => null }),
  from: Annotation({ reducer: keepFirst, default: () => null }),
  parked: Annotation({ reducer: merge, default: () => ({}) }),
  resumed: Annotation({ reducer: merge, default: () => ({}) }),
  held: Annotation({ reducer: merge, default: () => ({}) }),
})

function merge(current, update) {
  return { ...current, ...update }
}

function mergeOutputs(current, { [CHANGES_KEY]: changes = {}, ...given }) {
  const changed = Object.entries(changes).map(([key, fields]) => [key, { ...current[key], ...fields }])

  return { ...current, ...Object.fromEntries(changed), ...given }
}

function append(current, update) {
  return [...current, ...update]
}

function keepFirst(current, update) {
  return current ?? update
}

function nodeName(blockId) {
  return `${NODE_PREFIX}${blockId}`
}

function lineKey(line) {
  return `${line.from} ${line.port} ${line.to}`
}

function triesOf(tries, line) {
  return tries[lineKey(line)] ?? 0
}

function chooseNext(lines, { blockId, port, tries }) {
  const taken = lines.filter(line => line.from === blockId && line.port === port)
  const back = taken.filter(line => line.max)
  const open = back.filter(line => triesOf(tries, line) < line.max)
  const isSpent = open.length < back.length
  const isUsedUp = isSpent && open.length === 0
  const spentTargets = isUsedUp ? lines.filter(line => line.from === blockId && line.port === FLOW_SPENT_PORT) : []
  const nextTries = Object.fromEntries(open.map(line => [lineKey(line), triesOf(tries, line) + 1]))
  const forward = taken.filter(line => !line.max)

  if (isUsedUp && spentTargets.length === 0 && forward.length === 0) {
    return { targets: [], tries: nextTries, isStopped: true, leftBy: port }
  }

  const targets = [...forward, ...open, ...spentTargets].map(line => line.to)
  const leftBy = spentTargets.length > 0 ? FLOW_SPENT_PORT : port

  return { targets, tries: nextTries, isStopped: false, leftBy }
}

function triesSpentReason(block) {
  return `"${block.title}" used all its tries and nothing comes after.`
}

function failedReason(block, err) {
  return `"${block.title}" failed: ${err.message}`
}

function stoppedEnding(block) {
  return { status: FLOW_RUN_STOPPED, blockId: block.id, reason: triesSpentReason(block) }
}

function stopAt(block, { status, step, reason }) {
  return {
    next: { [block.id]: [] },
    steps: [{ blockId: block.id, ...step }],
    ending: { status, blockId: block.id, reason },
  }
}

function idsOf(map) {
  return Object.keys(map).filter(key => map[key])
}

function startFrom(startId) {
  return function route(state) {
    const resumed = idsOf(state.resumed)

    if (resumed.length > 0) return [...resumed, ...idsOf(state.held)].map(nodeName)

    return (state.from ?? [startId]).map(nodeName)
  }
}

function goBackTo(block, { values, updates, goTo }) {
  return {
    outputs: { [CHANGES_KEY]: updates, [block.ref]: values },
    next: { [block.id]: [goTo] },
    steps: [{ blockId: block.id, port: FLOW_AGAIN_PORT, values }],
  }
}

function followResult(block, result, { lines, tries }) {
  const { values, port, updates } = result

  if (result.stop) return stopAt(block, { status: FLOW_RUN_STOPPED, step: { values }, reason: result.stop })
  if (result.goTo) return goBackTo(block, result)

  const route = chooseNext(lines, { blockId: block.id, port, tries })

  return {
    outputs: { [CHANGES_KEY]: updates, [block.ref]: values },
    tries: route.tries,
    next: { [block.id]: route.targets },
    steps: [{ blockId: block.id, port: route.leftBy, values, got: result.got }],
    ending: route.isStopped ? stoppedEnding(block) : null,
  }
}

function timed(update, { startedAt, result = {} }) {
  const facts = { took: Date.now() - startedAt, waited: result.waited, wrappedUp: result.wrappedUp }

  return { ...update, steps: update.steps.map(step => ({ ...step, ...facts })) }
}

function isPending({ queuedAt, ranAt }, blockId) {
  return blockId in queuedAt && queuedAt[blockId] >= (ranAt[blockId] ?? NEVER_RAN)
}

function isParked(state, blockId) {
  return Boolean(state.parked[blockId])
}

function isOnItsWay(state, blockId) {
  return isPending(state, blockId) || (isParked(state, blockId) && Boolean(state.resumed[blockId]))
}

function isLeftToRun(state, blockId) {
  return isPending(state, blockId) || isParked(state, blockId)
}

function stepOf(config) {
  return config?.metadata?.langgraph_step ?? 0
}

function withQueue(update, { block, step }) {
  const queued = Object.fromEntries(update.next[block.id].map(target => [target, step]))

  return { ...update, queuedAt: queued, ranAt: { [block.id]: step } }
}

function parkAt(block, { ask, step }) {
  return {
    next: { [block.id]: [] },
    steps: [],
    parked: { [block.id]: { ...ask, blockId: block.id, id: `${block.id}-${step}` } },
  }
}

function settle(block, result, { state, lines, step }) {
  if (result.ask) return parkAt(block, { ask: result.ask, step })

  return followResult(block, result, { lines, tries: state.tries })
}

async function runOnce(block, { state, lines, execute, step }) {
  const startedAt = Date.now()
  const resumed = state.resumed[block.id] ?? null

  try {
    const result = await execute(block, state.outputs, resumed)

    return timed(settle(block, result, { state, lines, step }), { startedAt, result })
  } catch (err) {
    const reason = failedReason(block, err)

    return timed(stopAt(block, { status: FLOW_RUN_FAILED, step: { error: err.message }, reason }), { startedAt })
  }
}

function waitForUpstream(state, { block, upstream, step }) {
  if (upstream.some(blockId => isOnItsWay(state, blockId))) {
    return { next: { [block.id]: [block.id] }, queuedAt: { [block.id]: step }, held: { [block.id]: false } }
  }
  if (upstream.some(blockId => isParked(state, blockId))) {
    return { next: { [block.id]: [] }, queuedAt: { [block.id]: step }, held: { [block.id]: true } }
  }

  return null
}

function withMarksCleared(update, { block, state }) {
  const cleared = { ...update, held: { [block.id]: false } }

  if (!state.resumed[block.id]) return cleared

  return { ...cleared, resumed: { [block.id]: null }, parked: { [block.id]: null } }
}

function buildNode(block, { lines, execute, upstream }) {
  return async function runBlock(state, config) {
    const step = stepOf(config)

    if (state.ending) return { next: { [block.id]: [] } }

    const waiting = waitForUpstream(state, { block, upstream, step })

    if (waiting) return waiting

    const update = await runOnce(block, { state, lines, execute, step })

    return withMarksCleared(withQueue(update, { block, step }), { block, state })
  }
}

function pickTargets(blockId) {
  return function route(state) {
    const targets = state.next[blockId] ?? []

    if (state.ending || targets.length === 0) return END

    return targets.map(nodeName)
  }
}

function findUpstream(forward, blockId) {
  const found = new Set()
  const queue = [blockId]

  while (queue.length > 0) {
    const current = queue.shift()

    for (const line of forward) {
      if (line.to !== current || line.from === blockId || found.has(line.from)) continue

      found.add(line.from)
      queue.push(line.from)
    }
  }

  return [...found]
}

function joinUpstream(forward, blockId) {
  const arriving = forward.filter(line => line.to === blockId)

  return arriving.length > 1 ? findUpstream(forward, blockId) : []
}

function buildFlowGraph(graph, { execute, checkpointer }) {
  const stateGraph = new StateGraph(FLOW_STATE)
  const names = graph.blocks.map(block => nodeName(block.id))
  const forward = graph.lines.filter(line => !line.max)

  for (const block of graph.blocks) {
    const upstream = joinUpstream(forward, block.id)

    stateGraph.addNode(nodeName(block.id), buildNode(block, { lines: graph.lines, execute, upstream }))
  }

  stateGraph.addConditionalEdges(START, startFrom(graph.blocks.find(isStart).id), names)

  for (const block of graph.blocks) {
    stateGraph.addConditionalEdges(nodeName(block.id), pickTargets(block.id), [...names, END])
  }

  return stateGraph.compile({ checkpointer })
}

function countTries(line, steps) {
  const taken = steps.filter(step => step.blockId === line.from && step.port === line.port).length

  return Math.min(taken, line.max)
}

function triesBefore(lines, steps) {
  const back = lines.filter(line => line.max && countTries(line, steps) > 0)

  return Object.fromEntries(back.map(line => [lineKey(line), countTries(line, steps)]))
}

function startInput(lines, start) {
  if (!start) return {}

  return {
    from: start.blockIds,
    queuedAt: Object.fromEntries(start.blockIds.map(blockId => [blockId, QUEUED_BEFORE_START])),
    outputs: start.outputs,
    steps: start.steps,
    tries: triesBefore(lines, start.steps),
  }
}

function resumeInput(values, answers) {
  const parked = Object.entries(values.parked ?? {}).filter(([, ask]) => ask && ask.id in answers)

  if (parked.length === 0) return null

  return {
    resumed: Object.fromEntries(parked.map(([blockId, ask]) => [blockId, { answer: answers[ask.id], asked: ask }])),
  }
}

async function chooseInput(app, config, { answers, start, lines }) {
  const saved = await app.getState(config)

  if (answers) return resumeInput(saved.values, answers)
  if (saved.createdAt) return null

  return startInput(lines, start)
}

function asksOf(state) {
  return Object.values(state.parked ?? {})
    .filter(Boolean)
    .map(({ id, ...ask }) => ({ ...ask, interruptId: id }))
}

function withPending(state, graph) {
  const { ending, steps } = state

  if (ending?.status !== FLOW_RUN_FAILED) return steps

  const pending = graph.blocks.map(block => block.id).filter(id => id !== ending.blockId && isLeftToRun(state, id))
  const failed = steps.findLast(step => step.blockId === ending.blockId && step.error)

  if (pending.length === 0 || !failed) return steps

  return steps.map(step => (step === failed ? { ...step, pending } : step))
}

function withStop(steps, ending) {
  if (ending?.status !== FLOW_RUN_STOPPED) return steps

  const stop = steps.findLast(step => step.blockId === ending.blockId)

  return steps.map(step => (step === stop ? { ...step, stopped: true } : step))
}

function recursionLimitOf(graph) {
  const tries = graph.lines.reduce((sum, line) => sum + (line.max ?? 0), 0)

  return graph.blocks.length * (tries + 1) + RECURSION_MARGIN
}

export async function readFlowSteps(graph, { checkpointer, threadId }) {
  const app = buildFlowGraph(graph, { execute: null, checkpointer })
  const { values } = await app.getState({ configurable: { thread_id: threadId } })

  return withStop(withPending(values, graph), values.ending)
}

export async function runFlowGraph(graph, { execute, checkpointer, threadId, answers, start }) {
  const app = buildFlowGraph(graph, { execute, checkpointer })
  const config = { configurable: { thread_id: threadId }, recursionLimit: recursionLimitOf(graph) }
  const state = await app.invoke(await chooseInput(app, config, { answers, start, lines: graph.lines }), config)
  return { steps: withStop(withPending(state, graph), state.ending), ending: state.ending, asks: asksOf(state) }
}

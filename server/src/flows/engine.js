import { Annotation, Command, END, START, StateGraph, isGraphInterrupt } from '@langchain/langgraph'
import { FLOW_AGAIN_PORT, FLOW_RUN_FAILED, FLOW_RUN_STOPPED, FLOW_SPENT_PORT } from '../constants.js'
import { isStart } from './graph.js'

const RECURSION_LIMIT = 200
const NODE_PREFIX = 'block-'

function merge(current, update) {
  return { ...current, ...update }
}

function append(current, update) {
  return [...current, ...update]
}

function keepFirst(current, update) {
  return current ?? update
}

const FlowState = Annotation.Root({
  outputs: Annotation({ reducer: merge, default: () => ({}) }),
  tries: Annotation({ reducer: merge, default: () => ({}) }),
  next: Annotation({ reducer: merge, default: () => ({}) }),
  steps: Annotation({ reducer: append, default: () => [] }),
  ending: Annotation({ reducer: keepFirst, default: () => null }),
  from: Annotation({ reducer: keepFirst, default: () => null }),
})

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
  const spentTargets = isSpent ? lines.filter(line => line.from === blockId && line.port === FLOW_SPENT_PORT) : []
  const nextTries = Object.fromEntries(open.map(line => [lineKey(line), triesOf(tries, line) + 1]))
  const forward = taken.filter(line => !line.max)

  if (isSpent && spentTargets.length === 0 && forward.length === 0) {
    return { targets: [], tries: nextTries, isStopped: true }
  }

  const targets = [...forward, ...open, ...spentTargets].map(line => line.to)

  return { targets, tries: nextTries, isStopped: false }
}

function stoppedEnding(block) {
  return {
    status: FLOW_RUN_STOPPED,
    blockId: block.id,
    reason: `"${block.title}" used all its tries and nothing comes after.`,
  }
}

function stopAt(block, { status, step, reason }) {
  return {
    next: { [block.id]: [] },
    steps: [{ blockId: block.id, ...step }],
    ending: { status, blockId: block.id, reason },
  }
}

function startFrom(startId) {
  return function route(state) {
    return nodeName(state.from ?? startId)
  }
}

function goBackTo(block, { values, updates, goTo }) {
  return {
    outputs: { ...updates, [block.ref]: values },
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
    outputs: { ...updates, [block.ref]: values },
    tries: route.tries,
    next: { [block.id]: route.targets },
    steps: [{ blockId: block.id, port, values, got: result.got }],
    ending: route.isStopped ? stoppedEnding(block) : null,
  }
}

function timed(update, { startedAt, waited }) {
  return { ...update, steps: update.steps.map(step => ({ ...step, took: Date.now() - startedAt, waited })) }
}

function buildNode(block, { lines, execute }) {
  return async function runBlock(state) {
    const startedAt = Date.now()

    try {
      const result = await execute(block, state.outputs)

      return timed(followResult(block, result, { lines, tries: state.tries }), { startedAt, waited: result.waited })
    } catch (err) {
      if (isGraphInterrupt(err)) throw err

      const reason = `"${block.title}" failed: ${err.message}`

      return timed(stopAt(block, { status: FLOW_RUN_FAILED, step: { error: err.message }, reason }), { startedAt })
    }
  }
}

function pickTargets(blockId) {
  return function route(state) {
    const targets = state.next[blockId] ?? []

    if (targets.length === 0) return END

    return targets.map(nodeName)
  }
}

function buildFlowGraph(graph, { execute, checkpointer }) {
  const stateGraph = new StateGraph(FlowState)
  const names = graph.blocks.map(block => nodeName(block.id))

  for (const block of graph.blocks) {
    stateGraph.addNode(nodeName(block.id), buildNode(block, { lines: graph.lines, execute }))
  }

  stateGraph.addConditionalEdges(START, startFrom(graph.blocks.find(isStart).id), names)
  for (const block of graph.blocks) {
    stateGraph.addConditionalEdges(nodeName(block.id), pickTargets(block.id), [...names, END])
  }

  return stateGraph.compile({ checkpointer })
}

async function chooseInput(app, config, { answers, start }) {
  if (answers) return new Command({ resume: answers })

  const saved = await app.getState(config)

  if (saved.createdAt) return null

  return start ? { from: start.blockId, outputs: start.outputs, steps: start.steps } : {}
}

export async function runFlowGraph(graph, { execute, checkpointer, threadId, answers, start }) {
  const app = buildFlowGraph(graph, { execute, checkpointer })
  const config = { configurable: { thread_id: threadId }, recursionLimit: RECURSION_LIMIT }
  const state = await app.invoke(await chooseInput(app, config, { answers, start }), config)
  const asks = (state.__interrupt__ ?? []).map(({ id, value }) => ({ ...value, interruptId: id }))

  return { steps: state.steps, ending: state.ending, asks }
}

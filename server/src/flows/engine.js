import { Annotation, END, START, StateGraph } from '@langchain/langgraph'
import { FLOW_RUN_FAILED, FLOW_RUN_STOPPED, FLOW_SPENT_PORT } from '../constants.js'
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

  if (isSpent && spentTargets.length === 0) return { targets: [], tries: nextTries, isStopped: true }

  const forward = taken.filter(line => !line.max)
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

function buildNode(block, { lines, execute }) {
  return async function runBlock(state) {
    try {
      const { values, port } = await execute(block, state.outputs)
      const route = chooseNext(lines, { blockId: block.id, port, tries: state.tries })

      return {
        outputs: { [block.ref]: values },
        tries: route.tries,
        next: { [block.id]: route.targets },
        steps: [{ blockId: block.id, port, values }],
        ending: route.isStopped ? stoppedEnding(block) : null,
      }
    } catch (err) {
      return {
        next: { [block.id]: [] },
        steps: [{ blockId: block.id, error: err.message }],
        ending: { status: FLOW_RUN_FAILED, blockId: block.id, reason: `"${block.title}" failed: ${err.message}` },
      }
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

function buildFlowGraph(graph, execute) {
  const stateGraph = new StateGraph(FlowState)
  const names = graph.blocks.map(block => nodeName(block.id))

  for (const block of graph.blocks) {
    stateGraph.addNode(nodeName(block.id), buildNode(block, { lines: graph.lines, execute }))
  }

  stateGraph.addEdge(START, nodeName(graph.blocks.find(isStart).id))
  for (const block of graph.blocks) {
    stateGraph.addConditionalEdges(nodeName(block.id), pickTargets(block.id), [...names, END])
  }

  return stateGraph.compile()
}

export async function runFlowGraph(graph, execute) {
  const state = await buildFlowGraph(graph, execute).invoke({}, { recursionLimit: RECURSION_LIMIT })

  return { steps: state.steps, ending: state.ending }
}

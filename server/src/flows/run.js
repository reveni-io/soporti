import { FLOW_RUN_DONE, FLOW_RUN_FAILED, FLOW_RUN_RUNNING } from '../constants.js'
import { createFlowRun, finishFlowRun } from '../db/flow-runs.js'
import { runFlowGraph } from './engine.js'
import { createExecutor } from './executors.js'

const ERROR_MAX_LENGTH = 500

async function executeRun(flow, run, userId) {
  const refs = flow.graph.blocks.map(block => block.ref)
  const execute = createExecutor({ userId, trigger: run.trigger, refs })

  try {
    const { steps, ending } = await runFlowGraph(flow.graph, execute)
    const error = ending ? ending.reason.slice(0, ERROR_MAX_LENGTH) : null

    await finishFlowRun(run.id, { status: ending?.status ?? FLOW_RUN_DONE, steps, error })
  } catch (err) {
    console.error(`[flows] Failed to run flow ${flow.id}:`, err)
    await finishFlowRun(run.id, { status: FLOW_RUN_FAILED, steps: null, error: err.message.slice(0, ERROR_MAX_LENGTH) })
  }
}

export async function startFlowRun(flow, { userId, trigger }) {
  const run = await createFlowRun(flow.id, { status: FLOW_RUN_RUNNING, trigger })
  const finished = executeRun(flow, run, userId).catch(err => {
    console.error(`[flows] Failed to store run ${run.id}:`, err)
  })

  return { run, finished }
}

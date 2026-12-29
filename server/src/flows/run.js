import {
  FLOW_ASK_WAITS,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_WAIT_BLOCK,
  FLOW_WAIT_TIMES,
} from '../constants.js'
import { closeFlowAsks, createFlowAsks, takeFlowAnswers } from '../db/flow-asks.js'
import {
  claimAnsweredFlowRun,
  createFlowRun,
  finishFlowRun,
  listInterruptedFlowRuns,
  waitFlowRun,
} from '../db/flow-runs.js'
import { findFlowToRun } from '../db/flows.js'
import { getFlowCheckpointer, threadOf } from './checkpointer.js'
import { runFlowGraph } from './engine.js'
import { createExecutor } from './executors.js'
import { notifyFlowAsk, notifyFlowEnded } from './notify.js'

const ERROR_MAX_LENGTH = 500
const TEST_ASK_WAIT_MS = 3_600_000

function waitMsOf(block, run) {
  if (block.type === FLOW_WAIT_BLOCK) return FLOW_WAIT_TIMES[block.values.time]
  if (run.isTest) return TEST_ASK_WAIT_MS

  return FLOW_ASK_WAITS[block.values.wait]
}

function buildAskRow(flow, run, ask) {
  const block = flow.graph.blocks.find(candidate => candidate.id === ask.blockId)
  const waitMs = waitMsOf(block, run)

  return {
    runId: run.id,
    userId: ask.userId,
    interruptId: ask.interruptId,
    blockId: block.id,
    kind: block.type,
    title: block.title,
    text: ask.text,
    isEditable: ask.isEditable,
    expiresAt: waitMs ? new Date(Date.now() + waitMs) : null,
  }
}

async function waitForAnswers(flow, run, { steps, asks }) {
  const created = await createFlowAsks(asks.map(ask => buildAskRow(flow, run, ask)))

  await waitFlowRun(run.id, { steps })

  const toTell = run.isTest ? [] : created.filter(ask => ask.kind !== FLOW_WAIT_BLOCK)

  await Promise.all(toTell.map(ask => notifyFlowAsk(flow, ask)))

  await continueFlowRun(run.id)
}

async function forgetRunState(runId) {
  try {
    const checkpointer = await getFlowCheckpointer()

    await checkpointer.deleteThread(threadOf(runId))
  } catch (err) {
    console.error(`[flows] Failed to clear the saved state of run ${runId}:`, err.message)
  }
}

async function endRun(flow, run, { status, steps, error }) {
  await finishFlowRun(run.id, { status, steps, error })
  await closeFlowAsks(run.id)
  await forgetRunState(run.id)

  if (status !== FLOW_RUN_DONE && !run.isTest) await notifyFlowEnded(flow, { runId: run.id, status, reason: error })
}

export async function forgetFlowRuns(runIds) {
  await Promise.all(runIds.map(forgetRunState))
}

async function runGraph(flow, run, { answers, start }) {
  const execute = createExecutor({ userId: flow.userId, trigger: run.trigger, graph: flow.graph, isTest: run.isTest })
  const checkpointer = await getFlowCheckpointer()
  const threadId = threadOf(run.id)
  const { steps, ending, asks } = await runFlowGraph(flow.graph, { execute, checkpointer, threadId, answers, start })

  if (asks.length > 0 && !ending) return waitForAnswers(flow, run, { steps, asks })

  const error = ending ? ending.reason.slice(0, ERROR_MAX_LENGTH) : null

  await endRun(flow, run, { status: ending?.status ?? FLOW_RUN_DONE, steps, error })
}

async function advanceRun(flow, run, { answers, start } = {}) {
  try {
    await runGraph(flow, run, { answers, start })
  } catch (err) {
    console.error(`[flows] Failed to run flow ${flow.id}:`, err)
    await endRun(flow, run, { status: FLOW_RUN_FAILED, error: err.message.slice(0, ERROR_MAX_LENGTH) })
  }
}

async function findFlowAsStarted(run) {
  const flow = await findFlowToRun(run.flowId)

  return { ...flow, graph: run.graph ?? flow.graph }
}

export async function startFlowRun(flow, { userId, trigger, isTest = false, start = null }) {
  const run = await createFlowRun(flow.id, { status: FLOW_RUN_RUNNING, trigger, graph: flow.graph, isTest })
  const finished = advanceRun({ ...flow, userId }, run, { start }).catch(err => {
    console.error(`[flows] Failed to store run ${run.id}:`, err)
  })

  return { run, finished }
}

export async function continueFlowRun(runId) {
  const run = await claimAnsweredFlowRun(runId)

  if (!run) return

  const flow = await findFlowAsStarted(run)
  const answers = await takeFlowAnswers(run.id)

  await advanceRun(flow, run, { answers })
}

export async function resumeInterruptedFlowRuns() {
  const runs = await listInterruptedFlowRuns()

  for (const run of runs) await advanceRun(await findFlowAsStarted(run), run)
}

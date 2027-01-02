import {
  FLOW_ASK_WAITS,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_LEASE_MS,
  FLOW_RUN_RUNNING,
  FLOW_WAIT_BLOCK,
  FLOW_WAIT_TIMES,
} from '../constants.js'
import {
  closeFlowAsks,
  createFlowAsks,
  listUntoldFlowAsks,
  markFlowAnswersUsed,
  markFlowAskTold,
  readFlowAnswers,
} from '../db/flow-asks.js'
import {
  claimAnsweredFlowRun,
  claimInterruptedFlowRun,
  releaseFlowRun,
  createFlowRun,
  createItemFlowRun,
  finishFlowRun,
  isFlowRunLive,
  listInterruptedFlowRuns,
  renewFlowRunLeases,
  waitFlowRun,
} from '../db/flow-runs.js'
import { findFlowToRun } from '../db/flows.js'
import { getFlowCheckpointer, threadOf } from './checkpointer.js'
import { readFlowSteps, runFlowGraph } from './engine.js'
import { createExecutor } from './executors.js'
import { summarizeGuardChecks } from './guard-checks.js'
import { notifyFlowAsk, notifyFlowEnded } from './notify.js'

const RUN_BROKE =
  'Soporti hit an error of its own while running the flow. Run it again, and if it fails the same way, tell an admin: the server logs say what broke.'
const RUN_GONE = 'The run was stopped, or its flow deleted, before this block.'
const ERROR_MAX_LENGTH = 500
const LEASE_RENEW_MS = FLOW_RUN_LEASE_MS / 4

const activeRuns = new Map()
let leaseRenewal = null

async function renewLeases() {
  try {
    await renewFlowRunLeases([...activeRuns.keys()])
  } catch (err) {
    console.error('[flows] Failed to renew the lease of the runs at work:', err.message)
  }
}

function markActive(runId) {
  activeRuns.set(runId, (activeRuns.get(runId) ?? 0) + 1)

  if (leaseRenewal) return

  leaseRenewal = setInterval(renewLeases, LEASE_RENEW_MS)
  leaseRenewal.unref()
}

function markIdle(runId) {
  const count = activeRuns.get(runId) - 1

  if (count > 0) activeRuns.set(runId, count)
  else activeRuns.delete(runId)

  if (activeRuns.size > 0) return

  clearInterval(leaseRenewal)
  leaseRenewal = null
}

function waitMsOf(block, run) {
  if (block.type === FLOW_WAIT_BLOCK) return FLOW_WAIT_TIMES[block.values.time]
  if (run.isTest) return FLOW_ASK_WAITS.hour

  return FLOW_ASK_WAITS[block.values.wait]
}

function buildAskRow(flow, run, { ask, guard }) {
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
    guard,
    expiresAt: waitMs ? new Date(Date.now() + waitMs) : null,
  }
}

async function tellAbout(flow, ask) {
  await notifyFlowAsk(flow, ask)
  await markFlowAskTold(ask.id)
}

async function tellWhoAnswers(flow, run) {
  if (run.isTest) return

  const untold = await listUntoldFlowAsks(run.id)

  await Promise.all(untold.map(ask => tellAbout(flow, ask)))
}

async function waitForAnswers(flow, run, { steps, asks }) {
  const guard = summarizeGuardChecks(flow.graph, steps)

  await createFlowAsks(asks.map(ask => buildAskRow(flow, run, { ask, guard })))
  await tellWhoAnswers(flow, run)

  if (!(await waitFlowRun(run.id, { steps }))) return forgetEndedRun(run.id)

  try {
    await continueFlowRun(run.id)
  } catch (err) {
    console.error(`[flows] Failed to go on with run ${run.id} after an answer that came while it paused:`, err)
  }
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
  const isEnded = await finishFlowRun(run.id, { status, steps, error })

  await closeFlowAsks(run.id)
  await forgetRunState(run.id)

  if (isEnded && status !== FLOW_RUN_DONE && !run.isTest) {
    await notifyFlowEnded(flow, { runId: run.id, status, reason: error })
  }
}

async function forgetEndedRun(runId) {
  await closeFlowAsks(runId)
  await forgetRunState(runId)
}

export async function forgetFlowRuns(runIds) {
  await Promise.all(runIds.map(forgetEndedRun))
}

function whileLive(execute, runId) {
  return async function executeWhileLive(block, outputs, resumed) {
    if (!(await isFlowRunLive(runId))) return { values: {}, stop: RUN_GONE }

    return execute(block, outputs, resumed)
  }
}

async function failRun(flow, run, { err, steps }) {
  console.error(`[flows] Failed to run flow ${flow.id}:`, err)
  await endRun(flow, run, { status: FLOW_RUN_FAILED, steps, error: RUN_BROKE })
}

async function settleRun(flow, run, { answers, steps, ending, asks }) {
  if (answers) await markFlowAnswersUsed(run.id, Object.keys(answers))

  if (asks.length > 0 && !ending) return waitForAnswers(flow, run, { steps, asks })

  const error = ending ? ending.reason.slice(0, ERROR_MAX_LENGTH) : null

  await endRun(flow, run, { status: ending?.status ?? FLOW_RUN_DONE, steps, error })
}

async function runGraph(flow, run, { answers, start }) {
  const executor = createExecutor({ userId: flow.userId, trigger: run.trigger, graph: flow.graph, isTest: run.isTest })
  const execute = whileLive(executor, run.id)
  const checkpointer = await getFlowCheckpointer()
  const threadId = threadOf(run.id)

  return runFlowGraph(flow.graph, { execute, checkpointer, threadId, answers, start })
}

async function readStepsSoFar(flow, run) {
  try {
    const checkpointer = await getFlowCheckpointer()

    return await readFlowSteps(flow.graph, { checkpointer, threadId: threadOf(run.id) })
  } catch (err) {
    console.error(`[flows] Failed to read the steps of run ${run.id}:`, err)
    return undefined
  }
}

async function advanceRun(flow, run, { answers, start } = {}) {
  let steps

  markActive(run.id)

  try {
    const outcome = await runGraph(flow, run, { answers, start })

    steps = outcome.steps
    await settleRun(flow, run, { answers, ...outcome })
  } catch (err) {
    await failRun(flow, run, { err, steps: steps ?? (await readStepsSoFar(flow, run)) })
  } finally {
    markIdle(run.id)
  }
}

async function findFlowAsStarted(run) {
  const flow = await findFlowToRun(run.flowId)

  if (!flow) return null

  return { ...flow, graph: run.graph ?? flow.graph }
}

function createRun(flow, { trigger, isTest, start, itemKey }) {
  if (itemKey) return createItemFlowRun(flow.id, itemKey, { trigger, graph: flow.graph })

  return createFlowRun(flow.id, { status: FLOW_RUN_RUNNING, trigger, graph: flow.graph, isTest, start })
}

export async function startFlowRun(flow, { userId, trigger, isTest = false, start = null, itemKey = null }) {
  const run = await createRun(flow, { trigger, isTest, start, itemKey })

  if (!run) return { run: null, finished: null }

  const finished = advanceRun({ ...flow, userId }, run, { start }).catch(err => {
    console.error(`[flows] Failed to store run ${run.id}:`, err)
  })

  return { run, finished }
}

async function readContinuation(run) {
  const flow = await findFlowAsStarted(run)

  if (!flow) return null

  return { flow, answers: await readFlowAnswers(run.id) }
}

async function continueClaimedRun(runId) {
  const run = await claimAnsweredFlowRun(runId)

  if (!run) return

  const continuation = await readContinuation(run).catch(async err => {
    await releaseFlowRun(run.id)
    throw err
  })

  if (!continuation) return forgetRunState(run.id)

  await advanceRun(continuation.flow, run, { answers: continuation.answers })
}

export async function continueFlowRun(runId) {
  markActive(runId)

  try {
    await continueClaimedRun(runId)
  } finally {
    markIdle(runId)
  }
}

async function resumeRun(run) {
  if (!(await claimInterruptedFlowRun(run.id))) return

  const flow = await findFlowAsStarted(run)

  if (!flow) return forgetRunState(run.id)

  await advanceRun(flow, run, { start: run.start })
}

export async function resumeInterruptedFlowRuns(canResume = () => true) {
  const runs = await listInterruptedFlowRuns()
  const resumable = runs.filter(candidate => !activeRuns.has(candidate.id) && canResume(candidate))

  return resumable.map(run => ({ run, finished: resumeRun(run) }))
}

import { answerLateFlowAsks } from '../db/flow-asks.js'
import { claimFlowItem } from '../db/flow-items.js'
import { listEnabledFlows, setFlowCheckedAt } from '../db/flows.js'
import { LLM_CHANNEL_BOTS } from '../constants.js'
import { isChannelConfigured } from '../llm/model.js'
import { isStart, needsModel } from './graph.js'
import { continueFlowRun, resumeInterruptedFlowRuns, startFlowRun } from './run.js'
import { findTriggerSource } from './triggers.js'

const POLL_INTERVAL_MS = 5 * 60_000

const pollingFlows = new Set()
let intervalHandle = null

async function runItem(flow, source, item) {
  try {
    if (!(await claimFlowItem(flow.id, item.key))) return

    const trigger = await source.readItem(flow.userId, item)
    const { finished } = await startFlowRun(flow, { userId: flow.userId, trigger })

    await finished
  } catch (err) {
    console.error(`[flows] Failed to run flow ${flow.id} on ${item.key}:`, err.message)
  }
}

async function pollFlow(flow) {
  const checkedAt = new Date()
  const start = flow.graph.blocks.find(isStart)
  const source = findTriggerSource(flow.graph)
  const since = flow.triggerCheckedAt ?? checkedAt
  const { items, checkedUntil } = await source.findItems(flow.userId, start, since, { watchedSince: flow.updatedAt })

  for (const item of items) await runItem(flow, source, item)

  await setFlowCheckedAt(flow.id, checkedUntil ?? checkedAt)
}

async function pollFlowOnce(flow) {
  if (pollingFlows.has(flow.id)) return

  pollingFlows.add(flow.id)
  try {
    await pollFlow(flow)
  } catch (err) {
    console.error(`[flows] Failed to check what starts flow ${flow.id}:`, err.message)
  } finally {
    pollingFlows.delete(flow.id)
  }
}

async function continueLateRuns() {
  const runIds = await answerLateFlowAsks(new Date())

  for (const runId of runIds) await continueFlowRun(runId)
}

async function listFlowsToCheck() {
  const flows = await listEnabledFlows()

  if (await isChannelConfigured(LLM_CHANNEL_BOTS)) return flows

  return flows.filter(flow => !needsModel(flow.graph))
}

export async function runFlowPollOnce() {
  await continueLateRuns()

  const flows = await listFlowsToCheck()

  await Promise.all(flows.map(pollFlowOnce))
}

async function resumeRuns() {
  const resumed = await resumeInterruptedFlowRuns()

  if (resumed > 0) console.log(`[flows] Went on with ${resumed} runs a restart interrupted`)
}

export async function startFlowPoller() {
  if (intervalHandle) return

  resumeRuns().catch(err => console.error('[flows] Failed to go on with interrupted runs:', err.message))

  const tick = () => {
    runFlowPollOnce().catch(err => console.error('[flows] Poll failed:', err.message))
  }

  intervalHandle = setInterval(tick, POLL_INTERVAL_MS)
  intervalHandle.unref?.()
  tick()
}

export function stopFlowPoller() {
  if (!intervalHandle) return

  clearInterval(intervalHandle)
  intervalHandle = null
}

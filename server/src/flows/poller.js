import { answerLateFlowAsks } from '../db/flow-asks.js'
import { claimFlowItem, isFlowItemClaimed } from '../db/flow-items.js'
import { listAnsweredFlowRuns } from '../db/flow-runs.js'
import { findEnabledFlow, listEnabledFlows, setFlowCheckedAt, turnFlowOff } from '../db/flows.js'
import { FLOW_MAX_RUNNING, FLOW_MAX_TESTING, LLM_CHANNEL_BOTS } from '../constants.js'
import { isChannelConfigured } from '../llm/model.js'
import { createSemaphore } from '../documents/semaphore.js'
import { isStart, needsModel } from './graph.js'
import { continueFlowRun, resumeInterruptedFlowRuns, startFlowRun } from './run.js'
import { notifyFlowCannotCheck, notifyFlowMissed, notifyFlowTurnedOff } from './notify.js'
import { findTriggerSource } from './triggers.js'

const FLOW_RUN_SLOT_MS = 30 * 60_000
const POLL_INTERVAL_MS = 5 * 60_000
const MAX_ITEM_TRIES = 3
const MAX_HELD_CHECKS = 3
const MAX_FAILED_CHECKS = 3
const MAX_LISTED_ITEMS = 5
const CHECK_CONCURRENCY = 3

const HELD_MINUTES = ((MAX_HELD_CHECKS - 1) * POLL_INTERVAL_MS) / 60_000
const ONE_ITEM = 'it'
const SEVERAL_ITEMS = 'them'
const UNREAD_TICKETS = `Some tickets of its Zendesk view could not be read for ${MAX_HELD_CHECKS} checks in a row, about ${HELD_MINUTES} minutes, so a customer message from that time may not have started a run. Look for it in the view.`

const pollingFlows = new Set()
const itemFailures = new Map()
const heldChecks = new Map()
const gaveUpByFlow = new Map()
const heldResumes = new Map()
const failedChecks = new Map()
const runningByFlow = new Map()
const testingByFlow = new Map()
let checkSlots = createSemaphore(CHECK_CONCURRENCY)
let intervalHandle = null
let hasResumedInterrupted = false

function failureKey(flow, item) {
  return `${flow.id}:${item.key}`
}

function noteGaveUp(flow, item, err) {
  const notes = gaveUpByFlow.get(flow.id) ?? []

  gaveUpByFlow.set(flow.id, [...notes, { ref: item.ref ?? item.key, error: err.message }])
}

function gaveUpReason(notes) {
  const listed = notes
    .slice(0, MAX_LISTED_ITEMS)
    .map(note => note.ref)
    .join(', ')
  const more = notes.length > MAX_LISTED_ITEMS ? ` and ${notes.length - MAX_LISTED_ITEMS} more` : ''
  const them = notes.length === 1 ? ONE_ITEM : SEVERAL_ITEMS

  return `It gave up on ${listed}${more} after ${MAX_ITEM_TRIES} failed tries, so no run started for ${them}. The last error was: ${notes.at(-1).error}`
}

async function tellGaveUp(flow) {
  const notes = gaveUpByFlow.get(flow.id)

  if (!notes) return

  gaveUpByFlow.delete(flow.id)
  await notifyFlowMissed(flow, gaveUpReason(notes))
}

async function countFailure(flow, item, err) {
  const key = failureKey(flow, item)
  const failures = (itemFailures.get(key) ?? 0) + 1

  if (failures < MAX_ITEM_TRIES) {
    itemFailures.set(key, failures)

    return false
  }

  await claimFlowItem(flow.id, item.key)
  itemFailures.delete(key)
  console.error(`[flows] Flow ${flow.id} skips ${item.key} after ${failures} failed tries.`)
  noteGaveUp(flow, item, err)

  return true
}

function placesOf(isTest) {
  if (isTest) return { counts: testingByFlow, max: FLOW_MAX_TESTING }

  return { counts: runningByFlow, max: FLOW_MAX_RUNNING }
}

export function hasRoomForRun(flowId, { isTest = false } = {}) {
  const { counts, max } = placesOf(isTest)

  return (counts.get(flowId) ?? 0) < max
}

function countRunning(flowId, change, { isTest = false } = {}) {
  const { counts } = placesOf(isTest)
  const running = (counts.get(flowId) ?? 0) + change

  if (running > 0) counts.set(flowId, running)
  else counts.delete(flowId)
}

function slotFreed(finished) {
  return new Promise(resolve => {
    const timer = setTimeout(resolve, FLOW_RUN_SLOT_MS)

    timer.unref()
    finished.finally(() => {
      clearTimeout(timer)
      resolve()
    })
  })
}

function holdPlace(flowId, finished, place) {
  slotFreed(finished).then(() => countRunning(flowId, -1, place))
}

export function trackRun(flowId, finished, place = {}) {
  countRunning(flowId, 1, place)
  holdPlace(flowId, finished, place)
}

async function startItem(flow, source, item) {
  if (await isFlowItemClaimed(flow.id, item.key)) return { shouldGoOn: true, finished: null }

  try {
    const trigger = await source.readItem(flow.userId, item)

    const { finished } = await startFlowRun(flow, { userId: flow.userId, trigger, itemKey: item.key })

    itemFailures.delete(failureKey(flow, item))

    return { shouldGoOn: true, finished }
  } catch (err) {
    console.error(`[flows] Failed to run flow ${flow.id} on ${item.key}:`, err.message)

    return { shouldGoOn: await countFailure(flow, item, err), finished: null }
  }
}

async function runItem(flow, source, item) {
  if (!hasRoomForRun(flow.id)) return false

  countRunning(flow.id, 1)

  const { shouldGoOn, finished } = await startItem(flow, source, item).catch(err => {
    console.error(`[flows] Failed to check ${item.key} of flow ${flow.id}:`, err.message)

    return { shouldGoOn: false, finished: null }
  })

  if (finished) holdPlace(flow.id, finished)
  else countRunning(flow.id, -1)

  return shouldGoOn
}

function countHeld(flowId, retryFrom) {
  const last = heldChecks.get(flowId)

  return last?.from === retryFrom.getTime() ? last.held + 1 : 1
}

function isStillHolding(flowId, retryFrom) {
  const held = retryFrom ? countHeld(flowId, retryFrom) : 0

  if (retryFrom && held < MAX_HELD_CHECKS) {
    heldChecks.set(flowId, { from: retryFrom.getTime(), held })
    return true
  }

  heldChecks.delete(flowId)

  return false
}

async function nextCheckAt(flow, { since, checkedAt, found, results }) {
  if (!results.every(Boolean)) return since
  if (isStillHolding(flow.id, found.retryFrom)) return found.retryFrom
  if (found.retryFrom) await notifyFlowMissed(flow, UNREAD_TICKETS)

  return found.checkedUntil ?? checkedAt
}

async function turnOff(flow, reason) {
  heldChecks.delete(flow.id)

  if (await turnFlowOff(flow.id, flow.triggerCheckedAt)) await notifyFlowTurnedOff(flow, reason)
}

async function pollFlow(flow) {
  const checkedAt = new Date()
  const start = flow.graph.blocks.find(isStart)
  const source = findTriggerSource(flow.graph)
  const since = flow.triggerCheckedAt ?? checkedAt
  const found = await source.findItems(flow.userId, start, since, { watchedSince: flow.watchedSince })

  if (found.tooBig) return turnOff(flow, found.tooBig)

  const results = []

  for (const item of found.items) results.push(await runItem(flow, source, item))

  await tellGaveUp(flow)

  const next = await nextCheckAt(flow, { since, checkedAt, found, results })

  await setFlowCheckedAt(flow.id, next, flow.triggerCheckedAt)
}

function cannotCheckReason(err) {
  return `Soporti failed to check it ${MAX_FAILED_CHECKS} times in a row, so no run started meanwhile. It keeps trying and catches up once a check works. The last error was: ${err.message}`
}

function forgetUncheckedStreaks(flows) {
  const checked = new Set(flows.map(flow => flow.id))

  for (const flowId of failedChecks.keys()) {
    if (!checked.has(flowId)) failedChecks.delete(flowId)
  }
}

async function countFailedCheck(flow, err) {
  const failed = (failedChecks.get(flow.id) ?? 0) + 1

  failedChecks.set(flow.id, failed)

  if (failed === MAX_FAILED_CHECKS) await notifyFlowCannotCheck(flow, cannotCheckReason(err))
}

function canCheck(flow, isModelReady) {
  return isModelReady || !needsModel(flow.graph)
}

async function hasWhatItNeeds(flow) {
  return !needsModel(flow.graph) || isChannelConfigured(LLM_CHANNEL_BOTS)
}

async function checkFlow(listed) {
  const flow = await findEnabledFlow(listed.id)

  if (!flow || !(await hasWhatItNeeds(flow))) return

  try {
    await pollFlow(flow)
    failedChecks.delete(flow.id)
  } catch (err) {
    console.error(`[flows] Failed to check what starts flow ${flow.id}:`, err.message)
    await countFailedCheck(flow, err)
  }
}

async function pollFlowOnce(listed) {
  const release = await checkSlots.acquire()

  try {
    await checkFlow(listed)
  } catch (err) {
    console.error(`[flows] Failed to check flow ${listed.id}:`, err.message)
  } finally {
    pollingFlows.delete(listed.id)
    release()
  }
}

function logGoOnFailure(run, err) {
  console.error(`[flows] Failed to go on with answered run ${run.id}:`, err.message)
}

function goOnUnlessHeld(run, isModelReady) {
  const place = { isTest: run.isTest }

  if (!isModelReady && needsModel(run.graph)) return
  if (!hasRoomForRun(run.flowId, place)) return

  const finished = continueFlowRun(run.id).catch(err => logGoOnFailure(run, err))

  trackRun(run.flowId, finished, place)
}

export async function continueAnsweredRun(run) {
  try {
    goOnUnlessHeld(run, await isChannelConfigured(LLM_CHANNEL_BOTS))
  } catch (err) {
    logGoOnFailure(run, err)
  }
}

async function continueAnsweredRuns(isModelReady) {
  await answerLateFlowAsks(new Date())

  const runs = await listAnsweredFlowRuns()

  runs.forEach(run => goOnUnlessHeld(run, isModelReady))
}

async function listFlowsToCheck(isModelReady) {
  const flows = await listEnabledFlows()

  return flows.filter(flow => canCheck(flow, isModelReady))
}

export async function runFlowPollOnce() {
  const isModelReady = await isChannelConfigured(LLM_CHANNEL_BOTS)

  await resumeInterruptedRuns(isModelReady)
  await resumeHeldRuns(isModelReady)
  await continueAnsweredRuns(isModelReady)

  const flows = await listFlowsToCheck(isModelReady)
  const waiting = flows.filter(flow => !pollingFlows.has(flow.id))

  forgetUncheckedStreaks(flows)
  waiting.forEach(flow => pollingFlows.add(flow.id))

  await Promise.all(waiting.map(pollFlowOnce))
}

function trackResumedRun({ run, finished }) {
  const settled = finished.catch(err => {
    console.error(`[flows] Failed to go on with interrupted run ${run.id}:`, err.message)
  })

  holdPlace(run.flowId, settled, { isTest: run.isTest })
}

function couldResume(run, isModelReady) {
  const isWaitingForModel = !isModelReady && needsModel(run.graph)

  return !isWaitingForModel && hasRoomForRun(run.flowId, { isTest: run.isTest })
}

function canResumeNow(run, isModelReady) {
  if (!couldResume(run, isModelReady)) {
    heldResumes.set(run.id, run)

    return false
  }

  countRunning(run.flowId, 1, { isTest: run.isTest })

  return true
}

async function resumeRuns(canResume) {
  const resumed = await resumeInterruptedFlowRuns(canResume)

  resumed.forEach(trackResumedRun)
}

async function resumeInterruptedRuns(isModelReady) {
  if (hasResumedInterrupted) return

  hasResumedInterrupted = true

  try {
    await resumeRuns(run => canResumeNow(run, isModelReady))
  } catch (err) {
    hasResumedInterrupted = false
    console.error('[flows] Failed to go on with interrupted runs:', err.message)
  }
}

async function resumeHeldRuns(isModelReady) {
  const held = new Map(heldResumes)

  if (![...held.values()].some(run => couldResume(run, isModelReady))) return

  heldResumes.clear()

  try {
    await resumeRuns(run => held.has(run.id) && canResumeNow(run, isModelReady))
  } catch (err) {
    held.forEach((run, id) => heldResumes.set(id, run))
    console.error('[flows] Failed to go on with held runs:', err.message)
  }
}

function tick() {
  runFlowPollOnce().catch(err => console.error('[flows] Poll failed:', err.message))
}

export async function startFlowPoller() {
  if (intervalHandle) return

  intervalHandle = setInterval(tick, POLL_INTERVAL_MS)
  intervalHandle.unref?.()
  tick()
}

export function _resetFlowPollerForTests() {
  pollingFlows.clear()
  checkSlots = createSemaphore(CHECK_CONCURRENCY)
  itemFailures.clear()
  heldChecks.clear()
  gaveUpByFlow.clear()
  heldResumes.clear()
  failedChecks.clear()
  runningByFlow.clear()
  testingByFlow.clear()
  hasResumedInterrupted = false
}

export function stopFlowPoller() {
  if (!intervalHandle) return

  clearInterval(intervalHandle)
  intervalHandle = null
}

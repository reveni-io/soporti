import { isDeepStrictEqual } from 'node:util'
import { Router } from 'express'
import {
  FLOW_MAX_PER_USER,
  FLOW_MAX_RUNNING,
  FLOW_MAX_TESTING,
  FLOW_NAME_MAX_LENGTH,
  FLOW_NOT_FOUND,
  FLOW_RUN_WAITING,
  ID_RE,
  INVALID_RUN_ID,
  LLM_CHANNEL_BOTS,
  RUN_NOT_FOUND,
  SERVER_ERROR_STATUS,
} from '../constants.js'
import { findOpenFlowAsk } from '../db/flow-asks.js'
import {
  getFlowRun,
  listFlowRuns,
  listLastFlowRuns,
  listLiveFlowRunIds,
  clearFlowRunContinued,
  markFlowRunContinued,
  stopFlowRun,
  stopLiveFlowTests,
  stopWaitingFlowRuns,
} from '../db/flow-runs.js'
import { createFlow, deleteFlow, getFlow, listFlows, setFlowEnabled, updateFlow } from '../db/flows.js'
import { NoEmailMatchError } from '../flows/gmail-trigger.js'
import { findFlowProblem, isStart, needsModel, parseFlowGraph } from '../flows/graph.js'
import { findGoOnStart } from '../flows/go-on.js'
import { hasRoomForRun, trackRun } from '../flows/poller.js'
import { forgetFlowRuns, startFlowRun } from '../flows/run.js'
import { listFlowTemplates } from '../flows/templates.js'
import { findTriggerSource } from '../flows/triggers.js'
import { isChannelConfigured } from '../llm/model.js'
import { refuseApiKeys, refuseWhileImpersonating } from '../middleware/auth.js'
import { TicketReferenceError } from '../zendesk/client.js'

const FLOW_SUBJECT_FIELD = 'subject'
const FLOW_CUSTOMER_FIELD = 'customer'
const FLOW_BODY_FIELD = 'body'
const FLOW_TICKET_MAX_LENGTH = 200
const FLOW_SAMPLE_MAX_LENGTH = 5000
const TOO_MANY_REQUESTS_STATUS = 429
const SAMPLE_FIELDS = [FLOW_SUBJECT_FIELD, FLOW_CUSTOMER_FIELD, FLOW_BODY_FIELD]

const INVALID_FLOW_ID = 'Invalid flow ID.'
const INVALID_TEST_ID = 'Invalid test ID.'
const TEST_NOT_FOUND = 'Test not found.'
const FLOW_CHANGED = 'The flow changed while it was being turned on. Turn it on again.'
const FLOW_SAVED_ELSEWHERE =
  'This flow was saved from another tab or device at the same time. Reload the page to see that version, or make another change here to replace it.'

const ALREADY_WENT_ON = 'This run already went on from that block: open the newer run.'
const RUN_ALREADY_ENDED = 'This run already ended, so there is nothing to stop.'
const FLOW_BUSY = `This flow already has ${FLOW_MAX_RUNNING} runs at work. Run it again when one of them ends.`
const FLOW_BUSY_TESTING = `This flow already has ${FLOW_MAX_TESTING} tests at work. Test it again when one of them ends.`
const TOO_MANY_FLOWS = `You can have up to ${FLOW_MAX_PER_USER} flows. Delete one you no longer use to make another.`

const RUN_PLACE = { isTest: false }
const TEST_PLACE = { isTest: true }

const NO_MODEL =
  'This flow has an agent or a bot, and Soporti has no LLM to run them. Ask an admin to set one up in /admin.'

function parseFlowInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : ''

  if (!name || name.length > FLOW_NAME_MAX_LENGTH) {
    return { error: `The flow needs a name of up to ${FLOW_NAME_MAX_LENGTH} characters.` }
  }

  const graph = parseFlowGraph(body.graph)

  if (graph.error) return graph

  return { value: { name, graph: graph.value } }
}

function parseEnabled(body) {
  if (typeof body?.enabled !== 'boolean') return { error: '"enabled" must be true or false.' }

  return { value: body.enabled }
}

function parseTicketReference(body) {
  const ticket = ['string', 'number'].includes(typeof body?.ticket) ? String(body.ticket).trim() : ''

  if (ticket.length > FLOW_TICKET_MAX_LENGTH) return { error: 'That Zendesk ticket reference is too long.' }

  return { value: ticket }
}

function readSampleField(sample, field) {
  return typeof sample?.[field] === 'string' ? sample[field].trim() : ''
}

function parseSample(body) {
  const sample = Object.fromEntries(SAMPLE_FIELDS.map(field => [field, readSampleField(body?.sample, field)]))

  if (Object.values(sample).some(value => value.length > FLOW_SAMPLE_MAX_LENGTH)) {
    return { error: `Each field of the sample can be up to ${FLOW_SAMPLE_MAX_LENGTH} characters.` }
  }

  return { value: sample }
}

async function stopTests(flowId, userId) {
  await forgetFlowRuns(await stopLiveFlowTests(flowId, userId))
}

async function stopWaitingRuns(flowId, userId) {
  await forgetFlowRuns(await stopWaitingFlowRuns(flowId, userId))
}

async function stopRun(runId, owner) {
  const run = await stopFlowRun(runId, owner)

  if (run) await forgetFlowRuns([run.id])

  return run
}

async function startTest(flow, { userId, trigger }) {
  await stopTests(flow.id, userId)

  return startFlowRun(flow, { userId, trigger, isTest: true })
}

async function startGoOnRun(flow, { failed, start, userId }) {
  try {
    return await startFlowRun(flow, { userId, trigger: failed.trigger, start })
  } catch (err) {
    await clearFlowRunContinued(failed.id, userId)
    throw err
  }
}

async function goOnOnce(flow, { failed, start, userId }) {
  const isFirstGoOn = await markFlowRunContinued(failed.id, { flowId: flow.id, userId })

  if (!isFirstGoOn) return null

  return startGoOnRun(flow, { failed, start, userId })
}

function startCounted(flowId, starting, place) {
  trackRun(
    flowId,
    starting.then(
      started => started?.finished,
      () => null
    ),
    place
  )

  return starting
}

function isOutage(err) {
  const isServerDown = err.status === TOO_MANY_REQUESTS_STATUS || err.status >= SERVER_ERROR_STATUS

  return isServerDown || err.isTemporary === true || err.name === 'AbortError' || err instanceof TypeError
}

function isToldAsIs(err) {
  return err.needsReconnect === true || err instanceof NoEmailMatchError || err instanceof TicketReferenceError
}

async function readManualTrigger(source, { userId, ticket, start }) {
  try {
    return { trigger: await source.readManual(userId, ticket, start) }
  } catch (err) {
    if (isToldAsIs(err)) return { unreadable: err.message }
    if (isOutage(err)) throw err

    console.error('Failed to read what starts a flow run:', err)
    return { unreadable: source.unreadable }
  }
}

function startSettingsOf(graph) {
  const start = graph.blocks.find(isStart)

  return start ? { type: start.type, values: start.values } : null
}

async function findFlow(req, { mustRun, isTesting = false }) {
  const flow = await getFlow(req.flowId, req.user.id)

  if (!flow) return { refusal: { status: 404, error: FLOW_NOT_FOUND } }

  if (!mustRun) return { flow }

  const problem = findFlowProblem(flow.graph, { isTesting })

  if (problem) return { refusal: { status: 422, error: problem } }
  if (needsModel(flow.graph) && !(await isChannelConfigured(LLM_CHANNEL_BOTS))) {
    return { refusal: { status: 422, error: NO_MODEL } }
  }

  return { flow }
}

async function findFlowToStart(req, { lacks, missing, isTesting = false }) {
  const { flow, refusal } = await findFlow(req, { mustRun: true, isTesting })

  if (refusal) return { refusal }

  const source = findTriggerSource(flow.graph)

  if (lacks(source)) return { refusal: { status: 400, error: missing } }

  return { flow, source }
}

function parseRunId(raw, invalid) {
  if (!ID_RE.test(raw)) return { error: invalid }

  return { value: Number(raw) }
}

function parseIdParam(req, res, next, raw) {
  if (!ID_RE.test(raw)) return res.status(400).json({ error: INVALID_FLOW_ID })

  req.flowId = Number(raw)
  next()
}

const router = Router()

router.use(refuseApiKeys('API keys cannot manage or run flows.'))

router.param('id', parseIdParam)

router.get('/', async (req, res) => {
  try {
    const [flows, lastRuns] = await Promise.all([listFlows(req.user.id), listLastFlowRuns(req.user.id)])
    const lastRunOf = new Map(lastRuns.map(({ flowId, ...run }) => [flowId, run]))

    res.json({ flows: flows.map(flow => ({ ...flow, lastRun: lastRunOf.get(flow.id) ?? null })) })
  } catch (err) {
    console.error('Failed to list flows:', err)
    res.status(500).json({ error: 'Failed to list the flows.' })
  }
})

router.get('/templates', async (_req, res) => {
  try {
    res.json({ templates: await listFlowTemplates() })
  } catch (err) {
    console.error('Failed to list the flow templates:', err)
    res.status(500).json({ error: 'Failed to list the templates.' })
  }
})

router.get('/:id', async (req, res) => {
  try {
    const flow = await getFlow(req.flowId, req.user.id)

    if (!flow) return res.status(404).json({ error: FLOW_NOT_FOUND })

    res.json({ flow })
  } catch (err) {
    console.error('Failed to load a flow:', err)
    res.status(500).json({ error: 'Failed to load the flow.' })
  }
})

router.post('/', refuseWhileImpersonating, async (req, res) => {
  const { error, value } = parseFlowInput(req.body)

  if (error) return res.status(400).json({ error })

  try {
    const { flow, limitReached } = await createFlow(req.user.id, value)

    if (limitReached) return res.status(422).json({ error: TOO_MANY_FLOWS })

    res.status(201).json({ flow })
  } catch (err) {
    console.error('Failed to create a flow:', err)
    res.status(500).json({ error: 'Failed to create the flow.' })
  }
})

router.put('/:id', refuseWhileImpersonating, async (req, res) => {
  const receivedAt = new Date()
  const { error, value } = parseFlowInput(req.body)

  if (error) return res.status(400).json({ error })

  try {
    const saved = await getFlow(req.flowId, req.user.id)

    if (!saved) return res.status(404).json({ error: FLOW_NOT_FOUND })

    const isReady = !findFlowProblem(value.graph)
    const isTriggerChanged = !isDeepStrictEqual(startSettingsOf(saved.graph), startSettingsOf(value.graph))
    const flow = await updateFlow(req.flowId, req.user.id, { ...value, isReady, isTriggerChanged, receivedAt })

    if (flow) return res.json({ flow, turnedOff: saved.enabled && !isReady })

    if (await getFlow(req.flowId, req.user.id)) return res.status(409).json({ error: FLOW_SAVED_ELSEWHERE })

    res.status(404).json({ error: FLOW_NOT_FOUND })
  } catch (err) {
    console.error('Failed to update a flow:', err)
    res.status(500).json({ error: 'Failed to update the flow.' })
  }
})

router.patch('/:id', refuseWhileImpersonating, async (req, res) => {
  const { error, value: enabled } = parseEnabled(req.body)

  if (error) return res.status(400).json({ error })

  try {
    const { flow, refusal } = await findFlow(req, { mustRun: enabled })

    if (refusal) return res.status(refusal.status).json({ error: refusal.error })

    const checkedGraph = enabled ? flow.graph : null
    const updated = await setFlowEnabled(req.flowId, req.user.id, { enabled, checkedGraph })

    if (updated && !enabled) await stopWaitingRuns(req.flowId, req.user.id)
    if (updated) return res.json({ flow: updated })
    if (checkedGraph && (await getFlow(req.flowId, req.user.id))) return res.status(409).json({ error: FLOW_CHANGED })

    res.status(404).json({ error: FLOW_NOT_FOUND })
  } catch (err) {
    console.error('Failed to turn a flow on or off:', err)
    res.status(500).json({ error: 'Failed to update the flow.' })
  }
})

router.get('/:id/runs', async (req, res) => {
  try {
    if (!(await getFlow(req.flowId, req.user.id))) return res.status(404).json({ error: FLOW_NOT_FOUND })

    res.json(await listFlowRuns(req.flowId, req.user.id))
  } catch (err) {
    console.error('Failed to list the runs of a flow:', err)
    res.status(500).json({ error: 'Failed to list the runs of the flow.' })
  }
})

router.post('/:id/runs', refuseWhileImpersonating, async (req, res) => {
  const { error, value: ticket } = parseTicketReference(req.body)

  if (error) return res.status(400).json({ error })

  try {
    const { flow, source, refusal } = await findFlowToStart(req, {
      lacks: source => source.needsTicket && !ticket,
      missing: 'Say which Zendesk ticket to run the flow on.',
    })

    if (refusal) return res.status(refusal.status).json({ error: refusal.error })

    const start = flow.graph.blocks.find(isStart)
    const { trigger, unreadable } = await readManualTrigger(source, { userId: req.user.id, ticket, start })

    if (unreadable) return res.status(422).json({ error: unreadable })
    if (!hasRoomForRun(flow.id, RUN_PLACE)) return res.status(409).json({ error: FLOW_BUSY })

    const { run } = await startCounted(flow.id, startFlowRun(flow, { userId: req.user.id, trigger }), RUN_PLACE)

    res.status(202).json({ run })
  } catch (err) {
    console.error('Failed to start a flow run:', err)
    res.status(500).json({ error: 'Failed to run the flow.' })
  }
})

router.post('/:id/runs/:runId/go-on', refuseWhileImpersonating, async (req, res) => {
  const { error, value: runId } = parseRunId(req.params.runId, INVALID_RUN_ID)

  if (error) return res.status(400).json({ error })

  try {
    const { flow, refusal } = await findFlow(req, { mustRun: true })

    if (refusal) return res.status(refusal.status).json({ error: refusal.error })

    const failed = await getFlowRun(runId, {
      flowId: req.flowId,
      userId: req.user.id,
      isTest: false,
    })

    if (!failed) return res.status(404).json({ error: RUN_NOT_FOUND })

    const start = findGoOnStart(flow.graph, failed)

    if (!start) return res.status(409).json({ error: 'Only a run that failed at a block can go on from it.' })
    if (!hasRoomForRun(flow.id, RUN_PLACE)) return res.status(409).json({ error: FLOW_BUSY })

    const started = await startCounted(flow.id, goOnOnce(flow, { failed, start, userId: req.user.id }), RUN_PLACE)

    if (!started) return res.status(409).json({ error: ALREADY_WENT_ON })

    res.status(202).json({ run: started.run })
  } catch (err) {
    console.error('Failed to go on with a flow run:', err)
    res.status(500).json({ error: 'Failed to go on with the run.' })
  }
})

router.post('/:id/runs/:runId/stop', refuseWhileImpersonating, async (req, res) => {
  const { error, value: runId } = parseRunId(req.params.runId, INVALID_RUN_ID)

  if (error) return res.status(400).json({ error })

  try {
    const owner = { flowId: req.flowId, userId: req.user.id }
    const run = await stopRun(runId, owner)

    if (run) return res.json({ run })
    if (await getFlowRun(runId, { ...owner, isTest: false })) return res.status(409).json({ error: RUN_ALREADY_ENDED })

    res.status(404).json({ error: RUN_NOT_FOUND })
  } catch (err) {
    console.error('Failed to stop a flow run:', err)
    res.status(500).json({ error: 'Failed to stop the run.' })
  }
})

router.post('/:id/tests', refuseWhileImpersonating, async (req, res) => {
  const { error, value: sample } = parseSample(req.body)

  if (error) return res.status(400).json({ error })

  try {
    const { flow, source, refusal } = await findFlowToStart(req, {
      lacks: source => source.needsSample && !Object.values(sample).some(Boolean),
      missing: 'Write a sample to test the flow with.',
      isTesting: true,
    })

    if (refusal) return res.status(refusal.status).json({ error: refusal.error })
    if (!hasRoomForRun(flow.id, TEST_PLACE)) return res.status(409).json({ error: FLOW_BUSY_TESTING })

    const trigger = source.readSample(sample)
    const { run } = await startCounted(flow.id, startTest(flow, { userId: req.user.id, trigger }), TEST_PLACE)

    res.status(202).json({ run })
  } catch (err) {
    console.error('Failed to start a flow test:', err)
    res.status(500).json({ error: 'Failed to test the flow.' })
  }
})

router.get('/:id/tests/:runId', async (req, res) => {
  const { error, value: runId } = parseRunId(req.params.runId, INVALID_TEST_ID)

  if (error) return res.status(400).json({ error })

  try {
    const run = await getFlowRun(runId, { flowId: req.flowId, userId: req.user.id, isTest: true })

    if (!run) return res.status(404).json({ error: TEST_NOT_FOUND })

    const ask = run.status === FLOW_RUN_WAITING ? await findOpenFlowAsk(run.id, req.user.id) : null

    res.json({ run, ask })
  } catch (err) {
    console.error('Failed to read a flow test:', err)
    res.status(500).json({ error: 'Failed to read the test.' })
  }
})

router.delete('/:id/tests', refuseWhileImpersonating, async (req, res) => {
  try {
    if (!(await getFlow(req.flowId, req.user.id))) return res.status(404).json({ error: FLOW_NOT_FOUND })

    await stopTests(req.flowId, req.user.id)

    res.json({ ok: true })
  } catch (err) {
    console.error('Failed to stop the tests of a flow:', err)
    res.status(500).json({ error: 'Failed to stop the test.' })
  }
})

router.delete('/:id', refuseWhileImpersonating, async (req, res) => {
  try {
    const live = await listLiveFlowRunIds(req.flowId, req.user.id)
    const isDeleted = await deleteFlow(req.flowId, req.user.id)

    if (!isDeleted) return res.status(404).json({ error: FLOW_NOT_FOUND })

    await forgetFlowRuns(live)

    res.json({ ok: true })
  } catch (err) {
    console.error('Failed to delete a flow:', err)
    res.status(500).json({ error: 'Failed to delete the flow.' })
  }
})

export default router

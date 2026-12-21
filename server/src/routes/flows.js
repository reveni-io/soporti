import { Router } from 'express'
import { listFlowRuns, listWaitingFlowRunIds } from '../db/flow-runs.js'
import { createFlow, deleteFlow, getFlow, listFlows, setFlowEnabled, updateFlow } from '../db/flows.js'
import { findFlowProblem, parseFlowGraph } from '../flows/graph.js'
import { forgetFlowRuns, startFlowRun } from '../flows/run.js'
import { findTriggerSource } from '../flows/triggers.js'
import { refuseWhileImpersonating } from '../middleware/auth.js'

const ID_RE = /^\d{1,9}$/
const NAME_MAX_LENGTH = 80
const TICKET_MAX_LENGTH = 200
const FLOW_NOT_FOUND = 'Flow not found.'

function parseFlowInput(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : ''

  if (!name || name.length > NAME_MAX_LENGTH) {
    return { error: `The flow needs a name of up to ${NAME_MAX_LENGTH} characters.` }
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

  if (ticket.length > TICKET_MAX_LENGTH) return { error: 'That Zendesk ticket reference is too long.' }

  return { value: ticket }
}

async function readManualTrigger(source, userId, ticket) {
  try {
    return await source.readManual(userId, ticket)
  } catch (err) {
    console.error('Failed to read the ticket of a flow run:', err)
    return null
  }
}

async function findFlow(req, { mustRun }) {
  const flow = await getFlow(req.flowId, req.user.id)

  if (!flow) return { refusal: { status: 404, error: FLOW_NOT_FOUND } }

  const problem = mustRun ? findFlowProblem(flow.graph) : null

  if (problem) return { refusal: { status: 422, error: problem } }

  return { flow }
}

function parseIdParam(req, res, next, raw) {
  if (!ID_RE.test(raw)) return res.status(400).json({ error: 'Invalid flow ID.' })

  req.flowId = Number(raw)
  next()
}

const router = Router()

router.param('id', parseIdParam)

router.get('/', async (req, res) => {
  try {
    res.json({ flows: await listFlows(req.user.id) })
  } catch (err) {
    console.error('Failed to list flows:', err)
    res.status(500).json({ error: 'Failed to list the flows.' })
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
    res.status(201).json({ flow: await createFlow(req.user.id, value) })
  } catch (err) {
    console.error('Failed to create a flow:', err)
    res.status(500).json({ error: 'Failed to create the flow.' })
  }
})

router.put('/:id', refuseWhileImpersonating, async (req, res) => {
  const { error, value } = parseFlowInput(req.body)

  if (error) return res.status(400).json({ error })

  try {
    const isReady = !findFlowProblem(value.graph)
    const flow = await updateFlow(req.flowId, req.user.id, { ...value, isReady })

    if (!flow) return res.status(404).json({ error: FLOW_NOT_FOUND })

    res.json({ flow })
  } catch (err) {
    console.error('Failed to update a flow:', err)
    res.status(500).json({ error: 'Failed to update the flow.' })
  }
})

router.patch('/:id', refuseWhileImpersonating, async (req, res) => {
  const { error, value: enabled } = parseEnabled(req.body)

  if (error) return res.status(400).json({ error })

  try {
    const { refusal } = await findFlow(req, { mustRun: enabled })

    if (refusal) return res.status(refusal.status).json({ error: refusal.error })

    const updated = await setFlowEnabled(req.flowId, req.user.id, enabled)

    if (!updated) return res.status(404).json({ error: FLOW_NOT_FOUND })

    res.json({ flow: updated })
  } catch (err) {
    console.error('Failed to turn a flow on or off:', err)
    res.status(500).json({ error: 'Failed to update the flow.' })
  }
})

router.get('/:id/runs', async (req, res) => {
  try {
    res.json({ runs: await listFlowRuns(req.flowId, req.user.id) })
  } catch (err) {
    console.error('Failed to list the runs of a flow:', err)
    res.status(500).json({ error: 'Failed to list the runs of the flow.' })
  }
})

router.post('/:id/runs', refuseWhileImpersonating, async (req, res) => {
  const { error, value: ticket } = parseTicketReference(req.body)

  if (error) return res.status(400).json({ error })

  try {
    const { flow, refusal } = await findFlow(req, { mustRun: true })

    if (refusal) return res.status(refusal.status).json({ error: refusal.error })

    const source = findTriggerSource(flow.graph)

    if (source.needsTicket && !ticket) {
      return res.status(400).json({ error: 'Say which Zendesk ticket to run the flow on.' })
    }

    const trigger = await readManualTrigger(source, req.user.id, ticket)

    if (!trigger) return res.status(422).json({ error: 'Could not read that Zendesk ticket.' })

    const { run } = await startFlowRun(flow, { userId: req.user.id, trigger })

    res.status(202).json({ run })
  } catch (err) {
    console.error('Failed to start a flow run:', err)
    res.status(500).json({ error: 'Failed to run the flow.' })
  }
})

router.delete('/:id', refuseWhileImpersonating, async (req, res) => {
  try {
    const waiting = await listWaitingFlowRunIds(req.flowId, req.user.id)
    const removed = await deleteFlow(req.flowId, req.user.id)

    if (!removed) return res.status(404).json({ error: FLOW_NOT_FOUND })

    await forgetFlowRuns(waiting)

    res.json({ ok: true })
  } catch (err) {
    console.error('Failed to delete a flow:', err)
    res.status(500).json({ error: 'Failed to delete the flow.' })
  }
})

export default router

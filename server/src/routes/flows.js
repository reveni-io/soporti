import { Router } from 'express'
import { createFlow, deleteFlow, getFlow, listFlows, setFlowEnabled, updateFlow } from '../db/flows.js'
import { findFlowProblem, parseFlowGraph } from '../flows/graph.js'
import { refuseWhileImpersonating } from '../middleware/auth.js'

const ID_RE = /^\d{1,9}$/
const NAME_MAX_LENGTH = 80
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
    const flow = await getFlow(req.flowId, req.user.id)

    if (!flow) return res.status(404).json({ error: FLOW_NOT_FOUND })

    const problem = enabled ? findFlowProblem(flow.graph) : null

    if (problem) return res.status(422).json({ error: problem })

    const updated = await setFlowEnabled(req.flowId, req.user.id, enabled)

    if (!updated) return res.status(404).json({ error: FLOW_NOT_FOUND })

    res.json({ flow: updated })
  } catch (err) {
    console.error('Failed to turn a flow on or off:', err)
    res.status(500).json({ error: 'Failed to update the flow.' })
  }
})

router.delete('/:id', refuseWhileImpersonating, async (req, res) => {
  try {
    const removed = await deleteFlow(req.flowId, req.user.id)

    if (!removed) return res.status(404).json({ error: FLOW_NOT_FOUND })

    res.json({ ok: true })
  } catch (err) {
    console.error('Failed to delete a flow:', err)
    res.status(500).json({ error: 'Failed to delete the flow.' })
  }
})

export default router

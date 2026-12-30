import { Router } from 'express'
import { FLOW_TEMPLATE_ID_BYTES } from '../constants.js'
import { getFlow } from '../db/flows.js'
import { addFlowTemplate, removeFlowTemplate } from '../flows/templates.js'

const TEMPLATE_ID_RE = new RegExp(`^[a-f0-9]{${FLOW_TEMPLATE_ID_BYTES * 2}}$`)

const FLOW_ID_RE = /^\d{1,9}$/
const ABOUT_MAX_LENGTH = 200

const router = Router()

function parseTemplateInput(body) {
  const about = typeof body?.about === 'string' ? body.about.trim() : ''

  if (!FLOW_ID_RE.test(String(body?.flowId ?? ''))) return { error: 'Say which of your flows to share.' }
  if (!about || about.length > ABOUT_MAX_LENGTH) {
    return { error: `Say what the flow does in up to ${ABOUT_MAX_LENGTH} characters.` }
  }

  return { value: { flowId: Number(body.flowId), about } }
}

router.post('/', async (req, res) => {
  const { error, value } = parseTemplateInput(req.body)

  if (error) return res.status(400).json({ error })

  try {
    const flow = await getFlow(value.flowId, req.user.id)

    if (!flow) return res.status(404).json({ error: 'Flow not found.' })

    res
      .status(201)
      .json({ template: await addFlowTemplate({ name: flow.name, about: value.about, graph: flow.graph }) })
  } catch (err) {
    console.error('Failed to share a flow as a template:', err)
    res.status(500).json({ error: 'Failed to share the flow.' })
  }
})

router.delete('/:id', async (req, res) => {
  if (!TEMPLATE_ID_RE.test(req.params.id)) return res.status(400).json({ error: 'Invalid template ID.' })

  try {
    if (!(await removeFlowTemplate(req.params.id))) return res.status(404).json({ error: 'Template not found.' })

    res.status(204).end()
  } catch (err) {
    console.error('Failed to delete a flow template:', err)
    res.status(500).json({ error: 'Failed to delete the template.' })
  }
})

export default router

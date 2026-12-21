import { Router } from 'express'
import { answerFlowAsk, getFlowAsk, listOpenFlowAsks } from '../db/flow-asks.js'
import { continueFlowRun } from '../flows/run.js'
import { refuseWhileImpersonating } from '../middleware/auth.js'

const ID_RE = /^\d{1,9}$/
const TEXT_MAX_LENGTH = 4000
const APPROVAL_PORTS = ['yes', 'no']

function parseText(body) {
  const text = typeof body?.text === 'string' ? body.text.trim() : ''

  if (!text) return { error: 'Write an answer.' }
  if (text.length > TEXT_MAX_LENGTH) return { error: `The answer is too long (max ${TEXT_MAX_LENGTH} characters).` }

  return { value: text }
}

function parseApproval(ask, body) {
  if (!APPROVAL_PORTS.includes(body?.answer)) return { error: 'Answer yes or no.' }
  if (!ask.isEditable) return { value: { port: body.answer } }

  const text = parseText(body)

  if (text.error) return text

  return { value: { port: body.answer, text: text.value } }
}

function parseAnswer(ask, body) {
  if (ask.kind === 'approval') return parseApproval(ask, body)

  const text = parseText(body)

  if (text.error) return text

  return { value: { text: text.value } }
}

async function findAsk(req) {
  if (!ID_RE.test(req.params.id)) return { refusal: { status: 400, error: 'Invalid question ID.' } }

  const ask = await getFlowAsk(Number(req.params.id), req.user.id)

  if (!ask) return { refusal: { status: 404, error: 'Question not found.' } }

  return { ask }
}

function goOn(runId) {
  continueFlowRun(runId).catch(err => console.error(`[flows] Failed to go on with run ${runId}:`, err))
}

const router = Router()

router.get('/', async (req, res) => {
  try {
    res.json({ asks: await listOpenFlowAsks(req.user.id) })
  } catch (err) {
    console.error('Failed to list flow questions:', err)
    res.status(500).json({ error: 'Failed to load your questions.' })
  }
})

router.get('/:id', async (req, res) => {
  try {
    const { ask, refusal } = await findAsk(req)

    if (refusal) return res.status(refusal.status).json({ error: refusal.error })

    res.json({ ask })
  } catch (err) {
    console.error('Failed to load a flow question:', err)
    res.status(500).json({ error: 'Failed to load the question.' })
  }
})

router.post('/:id/answer', refuseWhileImpersonating, async (req, res) => {
  try {
    const { ask, refusal } = await findAsk(req)

    if (refusal) return res.status(refusal.status).json({ error: refusal.error })

    const { error, value } = parseAnswer(ask, req.body)

    if (error) return res.status(400).json({ error })

    const answered = await answerFlowAsk(ask.id, req.user.id, value)

    if (!answered) return res.status(409).json({ error: 'This question already has an answer.' })

    goOn(ask.runId)
    res.json({ ask: { ...ask, ...answered } })
  } catch (err) {
    console.error('Failed to answer a flow question:', err)
    res.status(500).json({ error: 'Failed to save your answer.' })
  }
})

export default router

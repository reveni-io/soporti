import { Router } from 'express'
import { answerFlowAsk, findAnswerRefusal, getFlowAsk, listOpenFlowAsks } from '../db/flow-asks.js'
import {
  FLOW_AGAIN_PORT,
  FLOW_APPROVAL_BLOCK,
  FLOW_LONG_TEXT_MAX_LENGTH,
  FLOW_NO_PORT,
  FLOW_YES_PORT,
  ID_RE,
} from '../constants.js'
import { findDraftingAgent, nextBlockTitles } from '../flows/graph.js'
import { continueAnsweredRun } from '../flows/poller.js'
import { refuseApiKeys, refuseWhileImpersonating } from '../middleware/auth.js'

const FLOW_NOTE_MAX_LENGTH = 1000
const APPROVAL_PORTS = [FLOW_YES_PORT, FLOW_NO_PORT]

const ALREADY_ANSWERED = 'This question already has an answer.'
const INVALID_ASK_ID = 'Invalid question ID.'
const ASK_NOT_FOUND = 'Question not found.'
const LOAD_FAILED = 'Failed to load the question.'
const LOAD_FAILED_LOG = 'Failed to load a flow question:'

function parseText(body, limit = FLOW_LONG_TEXT_MAX_LENGTH) {
  const text = typeof body?.text === 'string' ? body.text.trim() : ''

  if (!text) return { error: 'Write an answer.' }
  if (text.length > limit) return { error: `The answer is too long (max ${limit} characters).` }

  return { value: text }
}

function hasText(body) {
  return typeof body?.text === 'string' && body.text.trim() !== ''
}

function canDraftAgain(ask) {
  return ask.kind === FLOW_APPROVAL_BLOCK && ask.isEditable && Boolean(findDraftingAgent(ask.graph, ask.blockId))
}

function parseSendBack(ask, body) {
  const note = typeof body.note === 'string' ? body.note.trim() : ''

  if (!canDraftAgain(ask)) return { error: 'Only a draft written by an agent can go back to it.' }
  if (!note) return { error: 'Write what to change.' }
  if (note.length > FLOW_NOTE_MAX_LENGTH)
    return { error: `The note is too long (max ${FLOW_NOTE_MAX_LENGTH} characters).` }

  return { value: { port: FLOW_AGAIN_PORT, note } }
}

function parseApproval(ask, body) {
  if (body?.answer === FLOW_AGAIN_PORT) return parseSendBack(ask, body)
  if (!APPROVAL_PORTS.includes(body?.answer)) return { error: 'Answer yes or no.' }
  if (!ask.isEditable) return { value: { port: body.answer } }
  if (body.answer === FLOW_NO_PORT && !hasText(body)) return { value: { port: FLOW_NO_PORT } }

  const text = parseText(body, Math.max(FLOW_LONG_TEXT_MAX_LENGTH, ask.text.length))

  if (text.error) return text

  return { value: { port: body.answer, text: text.value } }
}

function parseAnswer(ask, body) {
  if (ask.kind === FLOW_APPROVAL_BLOCK) return parseApproval(ask, body)
  if (body?.stop === true) return { value: { stop: true } }

  const text = parseText(body)

  if (text.error) return text

  return { value: { text: text.value } }
}

function toAskView(ask, userId) {
  const { graph, ownerId, flowId, trigger, isTest: _isTest, ...view } = ask
  const isOwner = ownerId === userId
  const wrote = isOwner && trigger?.body ? { who: trigger.customer ?? trigger.from ?? '', text: trigger.body } : null

  return {
    ...view,
    flowId: isOwner ? flowId : null,
    wrote,
    next: nextBlockTitles(graph, ask.blockId),
    canDraftAgain: canDraftAgain(ask),
  }
}

function parseIdParam(req, res, next, raw) {
  if (!ID_RE.test(raw)) return res.status(400).json({ error: INVALID_ASK_ID })

  req.askId = Number(raw)
  next()
}

async function loadAsk(req, res, next) {
  try {
    req.ask = await getFlowAsk(req.askId, req.user.id)

    if (!req.ask) return res.status(404).json({ error: ASK_NOT_FOUND })

    next()
  } catch (err) {
    console.error(LOAD_FAILED_LOG, err)
    res.status(500).json({ error: LOAD_FAILED })
  }
}

const router = Router()

router.use(refuseApiKeys('API keys cannot read or answer flow questions.'))

router.param('id', parseIdParam)

router.get('/', async (req, res) => {
  try {
    res.json({ asks: await listOpenFlowAsks(req.user.id) })
  } catch (err) {
    console.error('Failed to list flow questions:', err)
    res.status(500).json({ error: 'Failed to load your questions.' })
  }
})

router.get('/:id', loadAsk, (req, res) => {
  try {
    res.json({ ask: toAskView(req.ask, req.user.id) })
  } catch (err) {
    console.error(LOAD_FAILED_LOG, err)
    res.status(500).json({ error: LOAD_FAILED })
  }
})

router.post('/:id/answer', refuseWhileImpersonating, loadAsk, async (req, res) => {
  const { ask } = req

  try {
    const { error, value } = parseAnswer(ask, req.body)

    if (error) return res.status(400).json({ error })

    const answered = await answerFlowAsk(ask.id, req.user.id, value)

    if (!answered) return res.status(409).json({ error: findAnswerRefusal(ask) ?? ALREADY_ANSWERED })

    continueAnsweredRun({ id: ask.runId, flowId: ask.flowId, graph: ask.graph, isTest: ask.isTest })
    res.json({ ask: toAskView({ ...ask, ...answered }, req.user.id) })
  } catch (err) {
    console.error('Failed to answer a flow question:', err)
    res.status(500).json({ error: 'Failed to save your answer.' })
  }
})

export default router

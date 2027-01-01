import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import { FLOW_LONG_TEXT_MAX_LENGTH, FLOW_NOTE_MAX_LENGTH } from '../constants.js'

vi.mock('../db/flow-asks.js', async importOriginal => {
  const actual = await importOriginal()

  return {
    ...actual,
    answerFlowAsk: vi.fn(),
    getFlowAsk: vi.fn(),
    listOpenFlowAsks: vi.fn(),
  }
})
vi.mock('../flows/poller.js', () => ({ continueAnsweredRun: vi.fn() }))

const { answerFlowAsk, getFlowAsk, listOpenFlowAsks } = await import('../db/flow-asks.js')
const { continueAnsweredRun } = await import('../flows/poller.js')
const { default: flowAsksRouter } = await import('./flow-asks.js')

const ALREADY_ANSWERED = 'This question already has an answer.'

const GRAPH = {
  blocks: [
    { id: 'b', type: 'agent', ref: 'draft', title: 'Write it', values: {} },
    { id: 'q', type: 'approval', ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
    { id: 'n', type: 'zendesk_note', ref: 'note', title: 'Leave the reply', values: {} },
  ],
  lines: [
    { from: 'b', port: 'out', to: 'q', max: null },
    { from: 'q', port: 'yes', to: 'n', max: null },
  ],
}
const STORED = {
  flowId: 3,
  ownerId: 9,
  isTest: false,
  graph: GRAPH,
  trigger: { customer: 'Marta', body: 'Two items are missing.' },
}
const APPROVAL = {
  id: 21,
  runId: 11,
  blockId: 'q',
  kind: 'approval',
  title: 'You say yes',
  text: 'Sorry!',
  isEditable: true,
}
const QUESTION = {
  id: 22,
  runId: 12,
  blockId: 'n',
  kind: 'question',
  title: 'Ask the team',
  text: 'Refund?',
  isEditable: true,
}

describe('flow asks routes', () => {
  let app

  beforeEach(() => {
    vi.clearAllMocks()
    app = express()
    app.use(express.json())
    app.use((req, _res, next) => {
      req.user = { id: 9 }
      next()
    })
    app.use('/', flowAsksRouter)
  })

  describe('GET /', () => {
    it('returns the open questions of the user', async () => {
      listOpenFlowAsks.mockResolvedValue([APPROVAL])

      const res = await request(app).get('/')

      expect(res.status).toBe(200)
      expect(res.body.asks).toEqual([APPROVAL])
      expect(listOpenFlowAsks).toHaveBeenCalledTimes(1)
      expect(listOpenFlowAsks).toHaveBeenCalledWith(9)
    })

    it('returns 500 when they cannot be loaded', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      listOpenFlowAsks.mockRejectedValue(new Error('DB down'))

      expect((await request(app).get('/')).status).toBe(500)

      consoleError.mockRestore()
    })
  })

  describe('GET /:id', () => {
    it('returns the question with what the customer wrote, what comes next and whether it can go back', async () => {
      getFlowAsk.mockResolvedValue({ ...APPROVAL, ...STORED })

      const res = await request(app).get('/21')

      expect(res.status).toBe(200)
      expect(res.body.ask).toEqual({
        ...APPROVAL,
        flowId: 3,
        wrote: { who: 'Marta', text: 'Two items are missing.' },
        next: ['Leave the reply'],
        canDraftAgain: true,
        guard: null,
      })
      expect(getFlowAsk).toHaveBeenCalledTimes(1)
      expect(getFlowAsk).toHaveBeenCalledWith(21, 9)
    })

    it('says what the guard before it decided, and on which try', async () => {
      const guard = { id: 'g', type: 'guard', ref: 'check', title: 'Legal', values: { guard: { title: 'Legal' } } }
      const steps = [
        { blockId: 'g', port: 'warn', values: { warnings: 'Gives a deadline: without its legal basis' } },
        { blockId: 'b', port: 'out', values: {} },
        { blockId: 'g', port: 'pass', values: { warnings: '' } },
      ]
      getFlowAsk.mockResolvedValue({
        ...APPROVAL,
        ...STORED,
        graph: { ...GRAPH, blocks: [...GRAPH.blocks, guard] },
        steps,
      })

      const res = await request(app).get('/21')

      expect(res.body.ask.guard).toEqual({
        name: 'Legal',
        passed: true,
        tries: 2,
        warnings: 'Gives a deadline: without its legal basis',
      })
      expect(res.body.ask.steps).toBeUndefined()
    })

    it('hides the run from someone else and shows no customer for a scheduled run', async () => {
      getFlowAsk.mockResolvedValue({ ...QUESTION, ...STORED, ownerId: 4, trigger: { at: '2026-12-21T09:00:00Z' } })

      const res = await request(app).get('/22')

      expect(res.body.ask).toMatchObject({ flowId: null, wrote: null, next: [], canDraftAgain: false })
    })

    it('names the sender of the email that started an email flow', async () => {
      const trigger = { id: 'm1', subject: 'Refund', from: 'Ana <ana@example.com>', body: 'Where is my refund?' }
      getFlowAsk.mockResolvedValue({ ...APPROVAL, ...STORED, trigger })

      const res = await request(app).get('/21')

      expect(res.status).toBe(200)
      expect(res.body.ask.wrote).toEqual({ who: 'Ana <ana@example.com>', text: 'Where is my refund?' })
    })

    it('does not show what the customer wrote to someone answering for the owner', async () => {
      const trigger = { customer: 'Marta', body: 'Please delete my data.' }
      getFlowAsk.mockResolvedValue({ ...QUESTION, ...STORED, ownerId: 4, trigger })

      const res = await request(app).get('/22')

      expect(res.status).toBe(200)
      expect(res.body.ask.wrote).toBeNull()
      expect(res.body.ask.flowId).toBeNull()
    })

    it('rejects an invalid id and returns 404 when it is not for the user', async () => {
      getFlowAsk.mockResolvedValue(null)

      expect((await request(app).get('/abc')).status).toBe(400)
      expect((await request(app).get('/21')).status).toBe(404)
    })

    it('returns 500 when it cannot be loaded', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      getFlowAsk.mockRejectedValue(new Error('DB down'))

      expect((await request(app).get('/21')).status).toBe(500)

      consoleError.mockRestore()
    })
  })

  describe('POST /:id/answer', () => {
    it('says yes with the edited text and lets the run go on', async () => {
      getFlowAsk.mockResolvedValue({ ...APPROVAL, ...STORED })
      answerFlowAsk.mockResolvedValue({ ...APPROVAL, answer: { port: 'yes', text: 'Sorry about that.' } })

      const res = await request(app).post('/21/answer').send({ answer: 'yes', text: ' Sorry about that. ' })

      expect(res.status).toBe(200)
      expect(res.body.ask.answer).toEqual({ port: 'yes', text: 'Sorry about that.' })
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: 'yes', text: 'Sorry about that.' })
      expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
      expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 11, flowId: 3, graph: GRAPH, isTest: false })
    })

    it('lets a test go on in the test places of its flow when its question is answered in the side panel', async () => {
      getFlowAsk.mockResolvedValue({ ...APPROVAL, ...STORED, isTest: true })
      answerFlowAsk.mockResolvedValue({ ...APPROVAL, answer: { port: 'no' } })

      const res = await request(app).post('/21/answer').send({ answer: 'no' })

      expect(res.status).toBe(200)
      expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
      expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 11, flowId: 3, graph: GRAPH, isTest: true })
    })

    it('takes a no on text that can be edited without asking for a text', async () => {
      getFlowAsk.mockResolvedValue({ ...APPROVAL, ...STORED })
      answerFlowAsk.mockResolvedValue({ ...APPROVAL, answer: { port: 'no' } })

      const res = await request(app).post('/21/answer').send({ answer: 'no', text: ' ' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: 'no' })
      expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
      expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 11, flowId: 3, graph: GRAPH, isTest: false })
    })

    it('says no to text that cannot be edited', async () => {
      getFlowAsk.mockResolvedValue({ ...APPROVAL, ...STORED, isEditable: false })
      answerFlowAsk.mockResolvedValue({ ...APPROVAL, answer: { port: 'no' } })

      const res = await request(app).post('/21/answer').send({ answer: 'no', text: 'ignored' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: 'no' })
    })

    it('sends a draft back to its agent with a note', async () => {
      getFlowAsk.mockResolvedValue({ ...APPROVAL, ...STORED })
      answerFlowAsk.mockResolvedValue({ ...APPROVAL, answer: { port: 'again', note: 'Shorter.' } })

      const res = await request(app).post('/21/answer').send({ answer: 'again', note: ' Shorter. ' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: 'again', note: 'Shorter.' })
      expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
      expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 11, flowId: 3, graph: GRAPH, isTest: false })
    })

    it('stops the run from a question', async () => {
      getFlowAsk.mockResolvedValue({ ...QUESTION, ...STORED })
      answerFlowAsk.mockResolvedValue({ ...QUESTION, answer: { stop: true } })

      const res = await request(app).post('/22/answer').send({ stop: true, text: '' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(22, 9, { stop: true })
    })

    it('answers a question', async () => {
      getFlowAsk.mockResolvedValue({ ...QUESTION, ...STORED })
      answerFlowAsk.mockResolvedValue({ ...QUESTION, answer: { text: 'Yes.' } })

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(22, 9, { text: 'Yes.' })
      expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
      expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 12, flowId: 3, graph: GRAPH, isTest: false })
    })

    it.each([
      [APPROVAL, { answer: 'maybe' }, 'Answer yes or no.'],
      [APPROVAL, { answer: 'yes', text: '' }, 'Write an answer.'],
      [APPROVAL, { answer: 'again', note: ' ' }, 'Write what to change.'],
      [
        APPROVAL,
        { answer: 'again', note: 'x'.repeat(FLOW_NOTE_MAX_LENGTH + 1) },
        `The note is too long (max ${FLOW_NOTE_MAX_LENGTH} characters).`,
      ],
      [
        { ...APPROVAL, isEditable: false },
        { answer: 'again', note: 'Shorter.' },
        'Only a draft written by an agent can go back to it.',
      ],
      [
        QUESTION,
        { text: 'x'.repeat(FLOW_LONG_TEXT_MAX_LENGTH + 1) },
        `The answer is too long (max ${FLOW_LONG_TEXT_MAX_LENGTH} characters).`,
      ],
    ])('rejects an answer that does not fit (%#)', async (ask, body, error) => {
      getFlowAsk.mockResolvedValue({ ...ask, ...STORED })

      const res = await request(app).post(`/${ask.id}/answer`).send(body)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe(error)
      expect(answerFlowAsk).not.toHaveBeenCalled()
    })

    it('rejects an invalid id and returns 404 when it is not for the user', async () => {
      getFlowAsk.mockResolvedValue(null)

      expect((await request(app).post('/abc/answer').send({ text: 'Yes.' })).status).toBe(400)
      expect((await request(app).post('/22/answer').send({ text: 'Yes.' })).status).toBe(404)
    })

    it('returns 409 when someone already answered', async () => {
      getFlowAsk.mockResolvedValue({ ...QUESTION, ...STORED })
      answerFlowAsk.mockResolvedValue(null)

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: ALREADY_ANSWERED })
      expect(continueAnsweredRun).not.toHaveBeenCalled()
    })

    it('returns 409 and says it already has an answer when it is answered again after the deadline', async () => {
      const expiresAt = new Date(Date.now() - 1000)
      getFlowAsk.mockResolvedValue({
        ...QUESTION,
        ...STORED,
        expiresAt,
        answeredAt: new Date(expiresAt.getTime() - 60_000),
      })
      answerFlowAsk.mockResolvedValue(null)

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: ALREADY_ANSWERED })
    })

    it('returns 409 and says the run ended when it ended before anyone answered', async () => {
      getFlowAsk.mockResolvedValue({ ...QUESTION, ...STORED, answeredAt: new Date(), answer: { closed: true } })
      answerFlowAsk.mockResolvedValue(null)

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'The run ended before anyone answered, so your answer no longer counts.' })
      expect(continueAnsweredRun).not.toHaveBeenCalled()
    })

    it('returns 409 and says the time ran out when the answer comes after the deadline', async () => {
      getFlowAsk.mockResolvedValue({ ...QUESTION, ...STORED, expiresAt: new Date(Date.now() - 1000) })
      answerFlowAsk.mockResolvedValue(null)

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'Its time ran out, so your answer no longer counts.' })
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(22, 9, { text: 'Yes.' })
      expect(continueAnsweredRun).not.toHaveBeenCalled()
    })

    it('returns 500 when the answer cannot be saved', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      getFlowAsk.mockResolvedValue({ ...QUESTION, ...STORED })
      answerFlowAsk.mockRejectedValueOnce(new Error('DB down'))

      expect((await request(app).post('/22/answer').send({ text: 'Yes.' })).status).toBe(500)

      consoleError.mockRestore()
    })
  })
})

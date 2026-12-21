import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

vi.mock('../db/flow-asks.js', () => ({ answerFlowAsk: vi.fn(), getFlowAsk: vi.fn(), listOpenFlowAsks: vi.fn() }))
vi.mock('../flows/run.js', () => ({ continueFlowRun: vi.fn() }))

const { answerFlowAsk, getFlowAsk, listOpenFlowAsks } = await import('../db/flow-asks.js')
const { continueFlowRun } = await import('../flows/run.js')
const { default: flowAsksRouter } = await import('./flow-asks.js')

const APPROVAL = { id: 21, runId: 11, kind: 'approval', title: 'You say yes', text: 'Sorry!', isEditable: true }
const QUESTION = { id: 22, runId: 12, kind: 'question', title: 'Ask the team', text: 'Refund?', isEditable: true }

describe('flow asks routes', () => {
  let app

  beforeEach(() => {
    vi.clearAllMocks()
    continueFlowRun.mockResolvedValue()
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
    it('returns the question when it is for the user', async () => {
      getFlowAsk.mockResolvedValue(APPROVAL)

      const res = await request(app).get('/21')

      expect(res.status).toBe(200)
      expect(res.body.ask).toEqual(APPROVAL)
      expect(getFlowAsk).toHaveBeenCalledWith(21, 9)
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
      getFlowAsk.mockResolvedValue(APPROVAL)
      answerFlowAsk.mockResolvedValue({ ...APPROVAL, answer: { port: 'yes', text: 'Sorry about that.' } })

      const res = await request(app).post('/21/answer').send({ answer: 'yes', text: ' Sorry about that. ' })

      expect(res.status).toBe(200)
      expect(res.body.ask.answer).toEqual({ port: 'yes', text: 'Sorry about that.' })
      expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: 'yes', text: 'Sorry about that.' })
      expect(continueFlowRun).toHaveBeenCalledWith(11)
    })

    it('says no to text that cannot be edited', async () => {
      getFlowAsk.mockResolvedValue({ ...APPROVAL, isEditable: false })
      answerFlowAsk.mockResolvedValue({ ...APPROVAL, answer: { port: 'no' } })

      const res = await request(app).post('/21/answer').send({ answer: 'no', text: 'ignored' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: 'no' })
    })

    it('answers a question', async () => {
      getFlowAsk.mockResolvedValue(QUESTION)
      answerFlowAsk.mockResolvedValue({ ...QUESTION, answer: { text: 'Yes.' } })

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledWith(22, 9, { text: 'Yes.' })
      expect(continueFlowRun).toHaveBeenCalledWith(12)
    })

    it.each([
      [APPROVAL, { answer: 'maybe' }, 'Answer yes or no.'],
      [APPROVAL, { answer: 'yes', text: '' }, 'Write an answer.'],
      [QUESTION, { text: 'x'.repeat(4001) }, 'The answer is too long (max 4000 characters).'],
    ])('rejects an answer that does not fit (%#)', async (ask, body, error) => {
      getFlowAsk.mockResolvedValue(ask)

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
      getFlowAsk.mockResolvedValue(QUESTION)
      answerFlowAsk.mockResolvedValue(null)

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(409)
      expect(continueFlowRun).not.toHaveBeenCalled()
    })

    it('logs when the run cannot go on, and returns 500 when the answer cannot be saved', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      getFlowAsk.mockResolvedValue(QUESTION)
      answerFlowAsk.mockResolvedValueOnce({ ...QUESTION, answer: { text: 'Yes.' } })
      continueFlowRun.mockRejectedValueOnce(new Error('boom'))

      expect((await request(app).post('/22/answer').send({ text: 'Yes.' })).status).toBe(200)
      await vi.waitFor(() =>
        expect(consoleError).toHaveBeenCalledWith('[flows] Failed to go on with run 12:', expect.any(Error))
      )

      answerFlowAsk.mockRejectedValueOnce(new Error('DB down'))
      expect((await request(app).post('/22/answer').send({ text: 'Yes.' })).status).toBe(500)
      consoleError.mockRestore()
    })
  })
})

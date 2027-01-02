import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import { INTEGRATION_PREFIX } from '../agent/sources.js'
import {
  FLOW_AGAIN_PORT,
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_LONG_TEXT_MAX_LENGTH,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_QUESTION_BLOCK,
  FLOW_YES_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
  MS_PER_SECOND,
} from '../constants.js'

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
      const approval = {
        id: 21,
        runId: 11,
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Sorry!',
        isEditable: true,
      }

      listOpenFlowAsks.mockResolvedValue([approval])

      const res = await request(app).get('/')

      expect(res.status).toBe(200)
      expect(res.body.asks).toEqual([approval])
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
    it('returns the question with what the customer wrote, what comes next, whether it can go back and what the guard decided', async () => {
      const guard = { name: 'Legal', passed: true, tries: 2, warnings: 'Gives a deadline: without its legal basis' }

      const approval = {
        id: 21,
        runId: 11,
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Sorry!',
        isEditable: true,
      }

      getFlowAsk.mockResolvedValue({
        ...approval,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
        guard,
      })

      const res = await request(app).get('/21')

      expect(res.status).toBe(200)
      expect(res.body.ask).toEqual({
        ...approval,
        flowId: 3,
        wrote: { who: 'Marta', text: 'Two items are missing.' },
        next: ['Leave the reply'],
        canDraftAgain: true,
        guard,
      })
      expect(getFlowAsk).toHaveBeenCalledTimes(1)
      expect(getFlowAsk).toHaveBeenCalledWith(21, 9)
    })

    it('hides the run from someone else and shows no customer for a scheduled run', async () => {
      getFlowAsk.mockResolvedValue({
        id: 22,
        runId: 12,
        blockId: 'n',
        kind: FLOW_QUESTION_BLOCK,
        title: 'Ask the team',
        text: 'Refund?',
        isEditable: true,
        flowId: 3,
        ownerId: 4,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger: { at: '2026-12-21T09:00:00Z' },
      })

      const res = await request(app).get('/22')

      expect(res.body.ask).toMatchObject({ flowId: null, wrote: null, next: [], canDraftAgain: false })
    })

    it('names the sender of the email that started an email flow', async () => {
      const trigger = { id: 'm1', subject: 'Refund', from: 'Ana <ana@example.com>', body: 'Where is my refund?' }

      getFlowAsk.mockResolvedValue({
        id: 21,
        runId: 11,
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Sorry!',
        isEditable: true,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger,
      })

      const res = await request(app).get('/21')

      expect(res.status).toBe(200)
      expect(res.body.ask.wrote).toEqual({ who: 'Ana <ana@example.com>', text: 'Where is my refund?' })
    })

    it('does not show what the customer wrote to someone answering for the owner', async () => {
      const trigger = { customer: 'Marta', body: 'Please delete my data.' }

      getFlowAsk.mockResolvedValue({
        id: 22,
        runId: 12,
        blockId: 'n',
        kind: FLOW_QUESTION_BLOCK,
        title: 'Ask the team',
        text: 'Refund?',
        isEditable: true,
        flowId: 3,
        ownerId: 4,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger,
      })

      const res = await request(app).get('/22')

      expect(res.status).toBe(200)
      expect(res.body.ask.wrote).toBeNull()
      expect(res.body.ask.flowId).toBeNull()
    })

    it('rejects an invalid id and returns 404 when it is not for the user', async () => {
      getFlowAsk.mockResolvedValue(null)

      const invalid = await request(app).get('/abc')
      const missing = await request(app).get('/21')

      expect([invalid.status, invalid.body]).toEqual([400, { error: 'Invalid question ID.' }])
      expect([missing.status, missing.body]).toEqual([404, { error: 'Question not found.' }])
      expect(getFlowAsk).toHaveBeenCalledTimes(1)
      expect(getFlowAsk).toHaveBeenCalledWith(21, 9)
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
      const graph = {
        blocks: [
          { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
          { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
        ],
        lines: [
          { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
          { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
        ],
      }
      const approval = {
        id: 21,
        runId: 11,
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Sorry!',
        isEditable: true,
      }

      getFlowAsk.mockResolvedValue({
        ...approval,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph,
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })
      answerFlowAsk.mockResolvedValue({ ...approval, answer: { port: FLOW_YES_PORT, text: 'Sorry about that.' } })

      const res = await request(app).post('/21/answer').send({ answer: FLOW_YES_PORT, text: ' Sorry about that. ' })

      expect(res.status).toBe(200)
      expect(res.body.ask.answer).toEqual({ port: FLOW_YES_PORT, text: 'Sorry about that.' })
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: FLOW_YES_PORT, text: 'Sorry about that.' })
      expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
      expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 11, flowId: 3, graph, isTest: false })
    })

    it('lets a test go on in the test places of its flow when its question is answered in the side panel', async () => {
      const graph = {
        blocks: [
          { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
          { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
        ],
        lines: [
          { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
          { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
        ],
      }
      const approval = {
        id: 21,
        runId: 11,
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Sorry!',
        isEditable: true,
      }

      getFlowAsk.mockResolvedValue({
        ...approval,
        flowId: 3,
        ownerId: 9,
        isTest: true,
        graph,
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })
      answerFlowAsk.mockResolvedValue({ ...approval, answer: { port: FLOW_NO_PORT } })

      const res = await request(app).post('/21/answer').send({ answer: FLOW_NO_PORT })

      expect(res.status).toBe(200)
      expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
      expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 11, flowId: 3, graph, isTest: true })
    })

    it('takes a no on text that can be edited without asking for a text', async () => {
      const graph = {
        blocks: [
          { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
          { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
        ],
        lines: [
          { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
          { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
        ],
      }
      const approval = {
        id: 21,
        runId: 11,
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Sorry!',
        isEditable: true,
      }

      getFlowAsk.mockResolvedValue({
        ...approval,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph,
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })
      answerFlowAsk.mockResolvedValue({ ...approval, answer: { port: FLOW_NO_PORT } })

      const res = await request(app).post('/21/answer').send({ answer: FLOW_NO_PORT, text: ' ' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: FLOW_NO_PORT })
      expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
      expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 11, flowId: 3, graph, isTest: false })
    })

    it('says no to text that cannot be edited', async () => {
      const approval = {
        id: 21,
        runId: 11,
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Sorry!',
        isEditable: true,
      }

      getFlowAsk.mockResolvedValue({
        ...approval,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
        isEditable: false,
      })
      answerFlowAsk.mockResolvedValue({ ...approval, answer: { port: FLOW_NO_PORT } })

      const res = await request(app).post('/21/answer').send({ answer: FLOW_NO_PORT, text: 'ignored' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: FLOW_NO_PORT })
    })

    it('sends a draft back to its agent with a note', async () => {
      const graph = {
        blocks: [
          { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
          { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
        ],
        lines: [
          { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
          { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
        ],
      }
      const approval = {
        id: 21,
        runId: 11,
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Sorry!',
        isEditable: true,
      }

      getFlowAsk.mockResolvedValue({
        ...approval,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph,
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })
      answerFlowAsk.mockResolvedValue({ ...approval, answer: { port: FLOW_AGAIN_PORT, note: 'Shorter.' } })

      const res = await request(app).post('/21/answer').send({ answer: FLOW_AGAIN_PORT, note: ' Shorter. ' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port: FLOW_AGAIN_PORT, note: 'Shorter.' })
      expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
      expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 11, flowId: 3, graph, isTest: false })
    })

    it('stops the run from a question', async () => {
      const question = {
        id: 22,
        runId: 12,
        blockId: 'n',
        kind: FLOW_QUESTION_BLOCK,
        title: 'Ask the team',
        text: 'Refund?',
        isEditable: true,
      }

      getFlowAsk.mockResolvedValue({
        ...question,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })
      answerFlowAsk.mockResolvedValue({ ...question, answer: { stop: true } })

      const res = await request(app).post('/22/answer').send({ stop: true, text: '' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(22, 9, { stop: true })
    })

    it('answers a question', async () => {
      const graph = {
        blocks: [
          { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
          { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
          { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
        ],
        lines: [
          { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
          { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
        ],
      }
      const question = {
        id: 22,
        runId: 12,
        blockId: 'n',
        kind: FLOW_QUESTION_BLOCK,
        title: 'Ask the team',
        text: 'Refund?',
        isEditable: true,
      }

      getFlowAsk.mockResolvedValue({
        ...question,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph,
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })
      answerFlowAsk.mockResolvedValue({ ...question, answer: { text: 'Yes.' } })

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(200)
      expect(answerFlowAsk).toHaveBeenCalledTimes(1)
      expect(answerFlowAsk).toHaveBeenCalledWith(22, 9, { text: 'Yes.' })
      expect(continueAnsweredRun).toHaveBeenCalledTimes(1)
      expect(continueAnsweredRun).toHaveBeenCalledWith({ id: 12, flowId: 3, graph, isTest: false })
    })

    it.each([
      [
        {
          id: 21,
          runId: 11,
          blockId: 'q',
          kind: FLOW_APPROVAL_BLOCK,
          title: 'You say yes',
          text: 'Sorry!',
          isEditable: true,
        },
        { answer: 'maybe' },
        'Answer yes or no.',
      ],
      [
        {
          id: 21,
          runId: 11,
          blockId: 'q',
          kind: FLOW_APPROVAL_BLOCK,
          title: 'You say yes',
          text: 'Sorry!',
          isEditable: true,
        },
        { answer: FLOW_YES_PORT, text: '' },
        'Write an answer.',
      ],
      [
        {
          id: 21,
          runId: 11,
          blockId: 'q',
          kind: FLOW_APPROVAL_BLOCK,
          title: 'You say yes',
          text: 'Sorry!',
          isEditable: true,
        },
        { answer: FLOW_AGAIN_PORT, note: ' ' },
        'Write what to change.',
      ],
      [
        {
          id: 21,
          runId: 11,
          blockId: 'q',
          kind: FLOW_APPROVAL_BLOCK,
          title: 'You say yes',
          text: 'Sorry!',
          isEditable: true,
        },
        { answer: FLOW_AGAIN_PORT, note: 'x'.repeat(1001) },
        'The note is too long (max 1000 characters).',
      ],
      [
        {
          id: 21,
          runId: 11,
          blockId: 'q',
          kind: FLOW_APPROVAL_BLOCK,
          title: 'You say yes',
          text: 'Sorry!',
          isEditable: false,
        },
        { answer: FLOW_AGAIN_PORT, note: 'Shorter.' },
        'Only a draft written by an agent can go back to it.',
      ],
      [
        {
          id: 22,
          runId: 12,
          blockId: 'n',
          kind: FLOW_QUESTION_BLOCK,
          title: 'Ask the team',
          text: 'Refund?',
          isEditable: true,
        },
        { text: 'x'.repeat(FLOW_LONG_TEXT_MAX_LENGTH + 1) },
        `The answer is too long (max ${FLOW_LONG_TEXT_MAX_LENGTH} characters).`,
      ],
    ])('rejects an answer that does not fit (%#)', async (ask, body, error) => {
      getFlowAsk.mockResolvedValue({
        ...ask,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })

      const res = await request(app).post(`/${ask.id}/answer`).send(body)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe(error)
      expect(answerFlowAsk).not.toHaveBeenCalled()
    })

    it.each([FLOW_YES_PORT, FLOW_NO_PORT])(
      'takes %s on an editable draft longer than the answer limit, as it was written',
      async port => {
        const draft = 'x'.repeat(FLOW_LONG_TEXT_MAX_LENGTH + 1)
        const approval = {
          id: 21,
          runId: 11,
          blockId: 'q',
          kind: FLOW_APPROVAL_BLOCK,
          title: 'You say yes',
          text: draft,
          isEditable: true,
        }

        getFlowAsk.mockResolvedValue({
          ...approval,
          flowId: 3,
          ownerId: 9,
          isTest: false,
          graph: {
            blocks: [
              { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
              {
                id: 'q',
                type: FLOW_APPROVAL_BLOCK,
                ref: 'yes',
                title: 'You say yes',
                values: { text: '@draft.reply' },
              },
            ],
            lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null }],
          },
          trigger: { customer: 'Marta', body: 'Two items are missing.' },
        })
        answerFlowAsk.mockResolvedValue({ ...approval, answer: { port, text: draft } })

        const res = await request(app).post('/21/answer').send({ answer: port, text: draft })

        expect(res.status).toBe(200)
        expect(answerFlowAsk).toHaveBeenCalledTimes(1)
        expect(answerFlowAsk).toHaveBeenCalledWith(21, 9, { port, text: draft })
      }
    )

    it('refuses an approval text longer than both the answer limit and the draft it was asked about', async () => {
      const draft = 'x'.repeat(FLOW_LONG_TEXT_MAX_LENGTH + 1)

      getFlowAsk.mockResolvedValue({
        id: 21,
        runId: 11,
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: draft,
        isEditable: true,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
          ],
          lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null }],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })

      const res = await request(app)
        .post('/21/answer')
        .send({ answer: FLOW_YES_PORT, text: `${draft}y` })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe(`The answer is too long (max ${FLOW_LONG_TEXT_MAX_LENGTH + 1} characters).`)
      expect(answerFlowAsk).not.toHaveBeenCalled()
    })

    it('refuses an approval text over the answer limit when the draft it was asked about is short', async () => {
      getFlowAsk.mockResolvedValue({
        id: 21,
        runId: 11,
        blockId: 'q',
        kind: FLOW_APPROVAL_BLOCK,
        title: 'You say yes',
        text: 'Sorry!',
        isEditable: true,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
          ],
          lines: [{ from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null }],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })

      const res = await request(app)
        .post('/21/answer')
        .send({ answer: FLOW_YES_PORT, text: 'x'.repeat(FLOW_LONG_TEXT_MAX_LENGTH + 1) })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe(`The answer is too long (max ${FLOW_LONG_TEXT_MAX_LENGTH} characters).`)
      expect(answerFlowAsk).not.toHaveBeenCalled()
    })

    it('refuses an answer while an admin is viewing Soporti as the user, before looking the question up', async () => {
      const viewedAs = express()
      viewedAs.use(express.json())
      viewedAs.use((req, _res, next) => {
        req.user = { id: 9 }
        req.impersonator = { id: 1 }
        next()
      })
      viewedAs.use('/', flowAsksRouter)

      const res = await request(viewedAs).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(403)
      expect(res.body).toEqual({ error: 'This is not available while you are viewing Soporti as another user.' })
      expect(getFlowAsk).not.toHaveBeenCalled()
      expect(answerFlowAsk).not.toHaveBeenCalled()
    })

    it('rejects an invalid id and returns 404 when it is not for the user', async () => {
      getFlowAsk.mockResolvedValue(null)

      const invalid = await request(app).post('/abc/answer').send({ text: 'Yes.' })
      const missing = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect([invalid.status, invalid.body]).toEqual([400, { error: 'Invalid question ID.' }])
      expect([missing.status, missing.body]).toEqual([404, { error: 'Question not found.' }])
      expect(getFlowAsk).toHaveBeenCalledTimes(1)
      expect(getFlowAsk).toHaveBeenCalledWith(22, 9)
      expect(answerFlowAsk).not.toHaveBeenCalled()
    })

    it('returns 409 when someone already answered', async () => {
      getFlowAsk.mockResolvedValue({
        id: 22,
        runId: 12,
        blockId: 'n',
        kind: FLOW_QUESTION_BLOCK,
        title: 'Ask the team',
        text: 'Refund?',
        isEditable: true,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })
      answerFlowAsk.mockResolvedValue(null)

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: ALREADY_ANSWERED })
      expect(continueAnsweredRun).not.toHaveBeenCalled()
    })

    it('returns 409 and says it already has an answer when it is answered again after the deadline', async () => {
      const expiresAt = new Date(Date.now() - MS_PER_SECOND)

      getFlowAsk.mockResolvedValue({
        id: 22,
        runId: 12,
        blockId: 'n',
        kind: FLOW_QUESTION_BLOCK,
        title: 'Ask the team',
        text: 'Refund?',
        isEditable: true,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
        expiresAt,
        answeredAt: new Date(expiresAt.getTime() - MS_PER_SECOND),
      })
      answerFlowAsk.mockResolvedValue(null)

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: ALREADY_ANSWERED })
    })

    it('returns 409 and says the run ended when it ended before anyone answered', async () => {
      getFlowAsk.mockResolvedValue({
        id: 22,
        runId: 12,
        blockId: 'n',
        kind: FLOW_QUESTION_BLOCK,
        title: 'Ask the team',
        text: 'Refund?',
        isEditable: true,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
        answeredAt: new Date(),
        answer: { closed: true },
      })
      answerFlowAsk.mockResolvedValue(null)

      const res = await request(app).post('/22/answer').send({ text: 'Yes.' })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'The run ended before anyone answered, so your answer no longer counts.' })
      expect(continueAnsweredRun).not.toHaveBeenCalled()
    })

    it('returns 409 and says the time ran out when the answer comes after the deadline', async () => {
      getFlowAsk.mockResolvedValue({
        id: 22,
        runId: 12,
        blockId: 'n',
        kind: FLOW_QUESTION_BLOCK,
        title: 'Ask the team',
        text: 'Refund?',
        isEditable: true,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
        expiresAt: new Date(Date.now() - MS_PER_SECOND),
      })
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

      getFlowAsk.mockResolvedValue({
        id: 22,
        runId: 12,
        blockId: 'n',
        kind: FLOW_QUESTION_BLOCK,
        title: 'Ask the team',
        text: 'Refund?',
        isEditable: true,
        flowId: 3,
        ownerId: 9,
        isTest: false,
        graph: {
          blocks: [
            { id: 'b', type: FLOW_AGENT_BLOCK, ref: 'draft', title: 'Write it', values: {} },
            { id: 'q', type: FLOW_APPROVAL_BLOCK, ref: 'yes', title: 'You say yes', values: { text: '@draft.reply' } },
            { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, ref: 'note', title: 'Leave the reply', values: {} },
          ],
          lines: [
            { from: 'b', port: FLOW_OUT_PORT, to: 'q', max: null },
            { from: 'q', port: FLOW_YES_PORT, to: 'n', max: null },
          ],
        },
        trigger: { customer: 'Marta', body: 'Two items are missing.' },
      })
      answerFlowAsk.mockRejectedValueOnce(new Error('DB down'))

      expect((await request(app).post('/22/answer').send({ text: 'Yes.' })).status).toBe(500)

      consoleError.mockRestore()
    })
  })
})

describe('flow asks routes with an API key', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('refuses to list, read or answer a question, so a key cannot approve what a flow writes', async () => {
    const keyApp = express()

    keyApp.use(express.json())
    keyApp.use((req, _res, next) => {
      req.user = { id: 9 }
      req.apiKey = { id: 4, sources: [`${INTEGRATION_PREFIX}notion`] }
      next()
    })
    keyApp.use('/', flowAsksRouter)

    const responses = await Promise.all([
      request(keyApp).get('/'),
      request(keyApp).get('/5'),
      request(keyApp).post('/5/answer').send({ approved: true }),
    ])

    for (const res of responses) {
      expect(res.status).toBe(403)
      expect(res.body).toEqual({ error: 'API keys cannot read or answer flow questions.' })
    }
    expect(listOpenFlowAsks).not.toHaveBeenCalled()
    expect(getFlowAsk).not.toHaveBeenCalled()
    expect(answerFlowAsk).not.toHaveBeenCalled()
    expect(continueAnsweredRun).not.toHaveBeenCalled()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

vi.mock('../db/flows.js', () => ({
  listFlows: vi.fn(),
  getFlow: vi.fn(),
  createFlow: vi.fn(),
  updateFlow: vi.fn(),
  setFlowEnabled: vi.fn(),
  deleteFlow: vi.fn(),
}))

vi.mock('../db/flow-runs.js', () => ({
  getFlowRun: vi.fn(),
  listFlowRuns: vi.fn(),
  listLastFlowRuns: vi.fn(),
  listWaitingFlowRunIds: vi.fn(),
  clearFlowRunContinued: vi.fn(),
  markFlowRunContinued: vi.fn(),
  stopLiveFlowTests: vi.fn(),
}))
vi.mock('../db/flow-asks.js', () => ({ findOpenFlowAsk: vi.fn() }))
vi.mock('../llm/model.js', () => ({ isChannelConfigured: vi.fn() }))
vi.mock('../flows/run.js', () => ({ forgetFlowRuns: vi.fn(), startFlowRun: vi.fn() }))
vi.mock('../flows/triggers.js', () => ({ findTriggerSource: vi.fn() }))
vi.mock('../flows/templates.js', () => ({ listFlowTemplates: vi.fn() }))

const { listFlows, getFlow, createFlow, updateFlow, setFlowEnabled, deleteFlow } = await import('../db/flows.js')
const {
  clearFlowRunContinued,
  getFlowRun,
  listFlowRuns,
  listLastFlowRuns,
  listWaitingFlowRunIds,
  markFlowRunContinued,
  stopLiveFlowTests,
} = await import('../db/flow-runs.js')
const { isChannelConfigured } = await import('../llm/model.js')
const { findOpenFlowAsk } = await import('../db/flow-asks.js')
const { forgetFlowRuns, startFlowRun } = await import('../flows/run.js')
const { findTriggerSource } = await import('../flows/triggers.js')
const { listFlowTemplates } = await import('../flows/templates.js')
const { NoEmailMatchError } = await import('../flows/gmail-trigger.js')
const { default: flowsRouter } = await import('./flows.js')

const EMPTY_GRAPH = { blocks: [], lines: [] }
const READY_GRAPH = {
  blocks: [
    {
      id: 'a',
      type: 'zendesk_tickets',
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 300,
      values: { view: { id: '360001', title: 'Support inbox' }, mode: 'ticket' },
    },
  ],
  lines: [],
}
const FLOW = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: EMPTY_GRAPH }
const TRIGGER = { id: '48213', subject: 'My order arrived broken' }
const EARLIER = { blockId: 'a', port: 'out', values: TRIGGER }
const FAILED = { id: 11, status: 'failed', trigger: TRIGGER, steps: [EARLIER, { blockId: 'a', error: 'Down.' }] }
const SAMPLE = { subject: 'My order arrived broken', customer: 'Alex', body: 'The box was crushed.' }
const ASK = { id: 21, runId: 11, kind: 'approval', title: 'You say yes', text: 'Send it?' }

describe('flows routes', () => {
  let app

  beforeEach(() => {
    vi.clearAllMocks()
    isChannelConfigured.mockResolvedValue(true)
    markFlowRunContinued.mockResolvedValue(true)
    app = express()
    app.use(express.json())
    app.use((req, _res, next) => {
      req.user = { id: 1 }
      next()
    })
    app.use('/', flowsRouter)
  })

  describe('GET /templates', () => {
    it('returns the flows an admin shared with everyone, or 500 when they cannot be read', async () => {
      const template = { id: 'a1b2c3d4', name: 'Legal replies', about: 'Answers legal emails.', graph: EMPTY_GRAPH }
      listFlowTemplates.mockResolvedValueOnce([template]).mockRejectedValueOnce(new Error('down'))
      vi.spyOn(console, 'error').mockImplementation(() => {})

      const listed = await request(app).get('/templates')
      const failed = await request(app).get('/templates')

      expect(listed.status).toBe(200)
      expect(listed.body).toEqual({ templates: [template] })
      expect(failed.status).toBe(500)
      expect(getFlow).not.toHaveBeenCalled()
    })
  })

  describe('GET /', () => {
    it('returns the flows of the user with the last run of each', async () => {
      const other = { ...FLOW, id: 9 }
      const lastRun = { id: 11, status: 'done', error: null, blockId: 'c', startedAt: '2026-12-21T09:00:00.000Z' }
      listFlows.mockResolvedValue([FLOW, other])
      listLastFlowRuns.mockResolvedValue([{ ...lastRun, flowId: FLOW.id }])

      const res = await request(app).get('/')

      expect(res.status).toBe(200)
      expect(res.body.flows).toEqual([
        { ...FLOW, lastRun },
        { ...other, lastRun: null },
      ])
      expect(listFlows).toHaveBeenCalledTimes(1)
      expect(listFlows).toHaveBeenCalledWith(1)
      expect(listLastFlowRuns).toHaveBeenCalledTimes(1)
      expect(listLastFlowRuns).toHaveBeenCalledWith(1)
    })

    it('returns 500 when the DB fails', async () => {
      listFlows.mockRejectedValue(new Error('boom'))

      const res = await request(app).get('/')

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Failed to list the flows.')
    })
  })

  describe('GET /:id', () => {
    it('rejects an id that is not a number', async () => {
      const res = await request(app).get('/nope')

      expect(res.status).toBe(400)
      expect(getFlow).not.toHaveBeenCalled()
    })

    it('returns 404 when the flow does not exist or is not owned', async () => {
      getFlow.mockResolvedValue(null)

      const res = await request(app).get('/3')

      expect(res.status).toBe(404)
      expect(getFlow).toHaveBeenCalledTimes(1)
      expect(getFlow).toHaveBeenCalledWith(3, 1)
    })

    it('returns the flow', async () => {
      getFlow.mockResolvedValue(FLOW)

      const res = await request(app).get('/3')

      expect(res.status).toBe(200)
      expect(res.body.flow).toEqual(FLOW)
    })

    it('returns 500 when the DB fails', async () => {
      getFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app).get('/3')

      expect(res.status).toBe(500)
    })
  })

  describe('POST /', () => {
    it('creates the flow with its name trimmed', async () => {
      createFlow.mockResolvedValue(FLOW)

      const res = await request(app).post('/').send({ name: '  Urgent tickets to Slack ', graph: EMPTY_GRAPH })

      expect(res.status).toBe(201)
      expect(res.body.flow).toEqual(FLOW)
      expect(createFlow).toHaveBeenCalledTimes(1)
      expect(createFlow).toHaveBeenCalledWith(1, { name: 'Urgent tickets to Slack', graph: EMPTY_GRAPH })
    })

    it.each([
      [{ name: ' ', graph: EMPTY_GRAPH }, 'The flow needs a name of up to 80 characters.'],
      [{ name: 'Flow', graph: { blocks: [] } }, 'The flow needs a list of blocks and a list of lines.'],
    ])('rejects an invalid flow (%#)', async (body, message) => {
      const res = await request(app).post('/').send(body)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe(message)
      expect(createFlow).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      createFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app).post('/').send({ name: 'Flow', graph: EMPTY_GRAPH })

      expect(res.status).toBe(500)
    })
  })

  describe('PUT /:id', () => {
    it('saves a flow that can run and leaves it on or off', async () => {
      const [start] = READY_GRAPH.blocks
      const stored = {
        ...start,
        x: 0,
        title: 'Tickets',
        values: { mode: 'ticket', view: { title: 'Support inbox', id: '360001' } },
      }
      getFlow.mockResolvedValue({ ...FLOW, graph: { ...READY_GRAPH, blocks: [stored] } })
      updateFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })

      const res = await request(app).put('/3').send({ name: FLOW.name, graph: READY_GRAPH })

      expect(res.status).toBe(200)
      expect(getFlow).toHaveBeenCalledTimes(1)
      expect(getFlow).toHaveBeenCalledWith(3, 1)
      expect(updateFlow).toHaveBeenCalledTimes(1)
      expect(updateFlow).toHaveBeenCalledWith(3, 1, {
        name: FLOW.name,
        graph: READY_GRAPH,
        isReady: true,
        restartsTrigger: false,
      })
    })

    it('saves a flow that cannot run yet so that it gets turned off', async () => {
      getFlow.mockResolvedValue(FLOW)
      updateFlow.mockResolvedValue(FLOW)

      const res = await request(app).put('/3').send({ name: FLOW.name, graph: EMPTY_GRAPH })

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ flow: FLOW })
      expect(updateFlow).toHaveBeenCalledTimes(1)
      expect(updateFlow).toHaveBeenCalledWith(3, 1, {
        name: FLOW.name,
        graph: EMPTY_GRAPH,
        isReady: false,
        restartsTrigger: false,
      })
    })

    it('restarts what the flow watches when its start block now watches something else', async () => {
      const [start] = READY_GRAPH.blocks
      const otherView = { ...start, values: { ...start.values, view: { id: '360002', title: 'Refunds' } } }
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      updateFlow.mockResolvedValue(FLOW)

      const res = await request(app)
        .put('/3')
        .send({ name: FLOW.name, graph: { ...READY_GRAPH, blocks: [otherView] } })

      expect(res.status).toBe(200)
      expect(updateFlow).toHaveBeenCalledTimes(1)
      expect(updateFlow).toHaveBeenCalledWith(3, 1, {
        name: FLOW.name,
        graph: { ...READY_GRAPH, blocks: [otherView] },
        isReady: true,
        restartsTrigger: true,
      })
    })

    it('returns 404 when the flow does not exist or is not owned', async () => {
      getFlow.mockResolvedValue(null)

      const res = await request(app).put('/3').send({ name: FLOW.name, graph: EMPTY_GRAPH })

      expect(res.status).toBe(404)
      expect(updateFlow).not.toHaveBeenCalled()
    })

    it('returns 404 when the flow is deleted while it is saved', async () => {
      getFlow.mockResolvedValue(FLOW)
      updateFlow.mockResolvedValue(null)

      const res = await request(app).put('/3').send({ name: FLOW.name, graph: EMPTY_GRAPH })

      expect(res.status).toBe(404)
    })

    it('returns 500 when the DB fails', async () => {
      getFlow.mockResolvedValue(FLOW)
      updateFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app).put('/3').send({ name: FLOW.name, graph: EMPTY_GRAPH })

      expect(res.status).toBe(500)
    })
  })

  describe('PATCH /:id', () => {
    it('rejects a value that is not true or false', async () => {
      const res = await request(app).patch('/3').send({ enabled: 'yes' })

      expect(res.status).toBe(400)
      expect(getFlow).not.toHaveBeenCalled()
    })

    it('returns 404 when the flow does not exist or is not owned', async () => {
      getFlow.mockResolvedValue(null)

      const res = await request(app).patch('/3').send({ enabled: true })

      expect(res.status).toBe(404)
    })

    it('refuses to turn on a flow that cannot run yet', async () => {
      getFlow.mockResolvedValue(FLOW)

      const res = await request(app).patch('/3').send({ enabled: true })

      expect(res.status).toBe(422)
      expect(res.body.error).toBe('Add a block that starts the flow.')
      expect(setFlowEnabled).not.toHaveBeenCalled()
    })

    it('refuses to turn on a flow with an agent when Soporti has no LLM to run it', async () => {
      const agent = {
        id: 'b',
        type: 'agent',
        title: 'Triage',
        ref: 'triage',
        x: 0,
        y: 0,
        values: { prompt: 'Read it', sources: [], outputs: ['urgency'] },
      }
      getFlow.mockResolvedValue({ ...FLOW, graph: { ...READY_GRAPH, blocks: [...READY_GRAPH.blocks, agent] } })
      isChannelConfigured.mockResolvedValue(false)

      const res = await request(app).patch('/3').send({ enabled: true })

      expect(res.status).toBe(422)
      expect(res.body.error).toBe(
        'This flow has an agent or a bot, and Soporti has no LLM to run them. Ask an admin to set one up in /admin.'
      )
      expect(isChannelConfigured).toHaveBeenCalledTimes(1)
      expect(isChannelConfigured).toHaveBeenCalledWith('bots')
      expect(setFlowEnabled).not.toHaveBeenCalled()
    })

    it('turns on a flow that can run', async () => {
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      setFlowEnabled.mockResolvedValue({ ...FLOW, graph: READY_GRAPH, enabled: true })

      const res = await request(app).patch('/3').send({ enabled: true })

      expect(res.status).toBe(200)
      expect(res.body.flow.enabled).toBe(true)
      expect(setFlowEnabled).toHaveBeenCalledTimes(1)
      expect(setFlowEnabled).toHaveBeenCalledWith(3, 1, true)
    })

    it('turns off a flow that cannot run', async () => {
      getFlow.mockResolvedValue({ ...FLOW, enabled: true })
      setFlowEnabled.mockResolvedValue(FLOW)

      const res = await request(app).patch('/3').send({ enabled: false })

      expect(res.status).toBe(200)
      expect(setFlowEnabled).toHaveBeenCalledTimes(1)
      expect(setFlowEnabled).toHaveBeenCalledWith(3, 1, false)
    })

    it('returns 500 when the DB fails', async () => {
      getFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app).patch('/3').send({ enabled: true })

      expect(res.status).toBe(500)
    })
  })

  describe('GET /:id/runs', () => {
    it('returns the runs of the flow and its graph as it is now', async () => {
      getFlow.mockResolvedValue(FLOW)
      listFlowRuns.mockResolvedValue({ graph: READY_GRAPH, runs: [{ id: 11, status: 'done', graph: null }] })

      const res = await request(app).get('/3/runs')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ graph: READY_GRAPH, runs: [{ id: 11, status: 'done', graph: null }] })
      expect(listFlowRuns).toHaveBeenCalledTimes(1)
      expect(listFlowRuns).toHaveBeenCalledWith(3, 1)
      expect(getFlow).toHaveBeenCalledTimes(1)
      expect(getFlow).toHaveBeenCalledWith(3, 1)
    })

    it('returns 404 for a flow that is missing or not yours, without reading runs', async () => {
      getFlow.mockResolvedValue(null)

      const res = await request(app).get('/3/runs')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Flow not found.' })
      expect(listFlowRuns).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      getFlow.mockResolvedValue(FLOW)
      listFlowRuns.mockRejectedValue(new Error('boom'))

      const res = await request(app).get('/3/runs')

      expect(res.status).toBe(500)
    })
  })

  describe('POST /:id/runs', () => {
    const readManual = vi.fn()

    beforeEach(() => {
      findTriggerSource.mockReturnValue({
        needsTicket: true,
        unreadable: 'Could not read that Zendesk ticket.',
        readManual,
      })
    })

    it('runs the flow on the ticket and answers before it ends', async () => {
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      readManual.mockResolvedValue(TRIGGER)
      startFlowRun.mockResolvedValue({ run: { id: 11, status: 'running' }, finished: Promise.resolve() })

      const res = await request(app).post('/3/runs').send({ ticket: 48213 })

      expect(res.status).toBe(202)
      expect(res.body.run).toEqual({ id: 11, status: 'running' })
      expect(findTriggerSource).toHaveBeenCalledTimes(1)
      expect(findTriggerSource).toHaveBeenCalledWith(READY_GRAPH)
      expect(readManual).toHaveBeenCalledTimes(1)
      expect(readManual).toHaveBeenCalledWith(1, '48213', READY_GRAPH.blocks[0])
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith({ ...FLOW, graph: READY_GRAPH }, { userId: 1, trigger: TRIGGER })
    })

    it('runs a flow that does not start from a ticket without one', async () => {
      findTriggerSource.mockReturnValue({ needsTicket: false, unreadable: 'No email.', readManual })
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      readManual.mockResolvedValue({ at: '2026-12-21T09:00:00.000Z', since: '' })
      startFlowRun.mockResolvedValue({ run: { id: 12, status: 'running' }, finished: Promise.resolve() })

      const res = await request(app).post('/3/runs').send({})

      expect(res.status).toBe(202)
      expect(readManual).toHaveBeenCalledTimes(1)
      expect(readManual).toHaveBeenCalledWith(1, '', READY_GRAPH.blocks[0])
    })

    it('rejects a ticket reference that is too long', async () => {
      const res = await request(app)
        .post('/3/runs')
        .send({ ticket: 'x'.repeat(201) })

      expect(res.status).toBe(400)
      expect(getFlow).not.toHaveBeenCalled()
    })

    it('asks which ticket to run a flow that starts from tickets on', async () => {
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })

      const res = await request(app).post('/3/runs').send({ ticket: ' ' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Say which Zendesk ticket to run the flow on.')
      expect(readManual).not.toHaveBeenCalled()
    })

    it('returns 404 when the flow does not exist or is not owned', async () => {
      getFlow.mockResolvedValue(null)

      const res = await request(app).post('/3/runs').send({ ticket: '48213' })

      expect(res.status).toBe(404)
    })

    it('refuses to run a flow that cannot run yet', async () => {
      getFlow.mockResolvedValue(FLOW)

      const res = await request(app).post('/3/runs').send({ ticket: '48213' })

      expect(res.status).toBe(422)
      expect(res.body.error).toBe('Add a block that starts the flow.')
      expect(readManual).not.toHaveBeenCalled()
    })

    it('says when the ticket cannot be read', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      readManual.mockRejectedValue(new Error('Zendesk API failed (404)'))

      const res = await request(app).post('/3/runs').send({ ticket: '48213' })

      expect(res.status).toBe(422)
      expect(res.body.error).toBe('Could not read that Zendesk ticket.')
      expect(startFlowRun).not.toHaveBeenCalled()
      consoleError.mockRestore()
    })

    it('says no email matches the search of the flow, with the search', async () => {
      findTriggerSource.mockReturnValue({ needsTicket: false, unreadable: 'No email.', readManual })
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      readManual.mockRejectedValue(new NoEmailMatchError('No email matches "label:legal".'))

      const res = await request(app).post('/3/runs').send({})

      expect(res.status).toBe(422)
      expect(res.body).toEqual({ error: 'No email matches "label:legal".' })
      expect(readManual).toHaveBeenCalledTimes(1)
      expect(readManual).toHaveBeenCalledWith(1, '', READY_GRAPH.blocks[0])
      expect(startFlowRun).not.toHaveBeenCalled()
    })

    it('returns 500 when the run cannot start', async () => {
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      readManual.mockResolvedValue(TRIGGER)
      startFlowRun.mockRejectedValue(new Error('boom'))

      const res = await request(app).post('/3/runs').send({ ticket: '48213' })

      expect(res.status).toBe(500)
    })
  })

  describe('POST /:id/runs/:runId/go-on', () => {
    it('starts a new run at the block that failed, with the same ticket and what came before', async () => {
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      getFlowRun.mockResolvedValue(FAILED)
      startFlowRun.mockResolvedValue({ run: { id: 12, status: 'running' }, finished: Promise.resolve() })

      const res = await request(app).post('/3/runs/11/go-on')

      expect(res.status).toBe(202)
      expect(res.body.run).toEqual({ id: 12, status: 'running' })
      expect(getFlowRun).toHaveBeenCalledTimes(1)
      expect(getFlowRun).toHaveBeenCalledWith(11, { flowId: 3, userId: 1, isTest: false })
      expect(markFlowRunContinued).toHaveBeenCalledTimes(1)
      expect(markFlowRunContinued).toHaveBeenCalledWith(11, { flowId: 3, userId: 1 })
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith(
        { ...FLOW, graph: READY_GRAPH },
        { userId: 1, trigger: TRIGGER, start: { blockIds: ['a'], steps: [EARLIER], outputs: { ticket: TRIGGER } } }
      )
    })

    it('refuses a bad id, a run that is not there and one that did not fail at a block', async () => {
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      getFlowRun.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...FAILED, status: 'done' })

      expect((await request(app).post('/3/runs/x/go-on')).status).toBe(400)
      expect((await request(app).post('/3/runs/11/go-on')).status).toBe(404)

      const res = await request(app).post('/3/runs/11/go-on')
      expect(res.status).toBe(409)
      expect(res.body.error).toBe('Only a run that failed at a block can go on from it.')
      expect(startFlowRun).not.toHaveBeenCalled()
    })

    it('goes on only once from the same failed run', async () => {
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      getFlowRun.mockResolvedValue(FAILED)
      markFlowRunContinued.mockResolvedValue(false)

      const res = await request(app).post('/3/runs/11/go-on')

      expect(res.status).toBe(409)
      expect(res.body.error).toBe('This run already went on from that block: open the newer run.')
      expect(startFlowRun).not.toHaveBeenCalled()
    })

    it('lets the run go on again when the newer run could not start', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      getFlowRun.mockResolvedValue(FAILED)
      startFlowRun.mockRejectedValue(new Error('boom'))

      const res = await request(app).post('/3/runs/11/go-on')

      expect(res.status).toBe(500)
      expect(clearFlowRunContinued).toHaveBeenCalledTimes(1)
      expect(clearFlowRunContinued).toHaveBeenCalledWith(11, 1)
      consoleError.mockRestore()
    })

    it('refuses a flow that cannot run, and returns 500 when it breaks', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
      getFlow.mockResolvedValueOnce(FLOW).mockRejectedValueOnce(new Error('boom'))

      expect((await request(app).post('/3/runs/11/go-on')).status).toBe(422)
      expect((await request(app).post('/3/runs/11/go-on')).status).toBe(500)
      expect(consoleError).toHaveBeenCalledTimes(1)
      expect(consoleError).toHaveBeenCalledWith('Failed to go on with a flow run:', expect.any(Error))
      consoleError.mockRestore()
    })
  })

  describe('POST /:id/tests', () => {
    const readSample = vi.fn(sample => ({ id: '', url: '', ...sample }))

    beforeEach(() => {
      findTriggerSource.mockReturnValue({ needsSample: true, readSample })
      getFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })
      stopLiveFlowTests.mockResolvedValue([9])
      startFlowRun.mockResolvedValue({ run: { id: 11, status: 'running', isTest: true }, finished: Promise.resolve() })
    })

    it('stops the last test waiting for an answer and tests the flow on the sample ticket', async () => {
      const res = await request(app)
        .post('/3/tests')
        .send({ sample: { ...SAMPLE, subject: '  My order arrived broken ' } })

      expect(res.status).toBe(202)
      expect(res.body.run).toEqual({ id: 11, status: 'running', isTest: true })
      expect(stopLiveFlowTests).toHaveBeenCalledTimes(1)
      expect(stopLiveFlowTests).toHaveBeenCalledWith(3, 1)
      expect(forgetFlowRuns).toHaveBeenCalledTimes(1)
      expect(forgetFlowRuns).toHaveBeenCalledWith([9])
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith(
        { ...FLOW, graph: READY_GRAPH },
        { userId: 1, trigger: { id: '', url: '', ...SAMPLE }, isTest: true }
      )
    })

    it('tests a flow that does not start from a ticket without a sample', async () => {
      findTriggerSource.mockReturnValue({ needsSample: false, readSample: () => ({ at: 'now', since: '' }) })

      const res = await request(app).post('/3/tests').send({})

      expect(res.status).toBe(202)
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith(expect.anything(), {
        userId: 1,
        trigger: { at: 'now', since: '' },
        isTest: true,
      })
    })

    it('tests a flow whose start is not filled in yet, since the sample stands in for it', async () => {
      const start = { ...READY_GRAPH.blocks[0], values: { mode: 'ticket' } }
      getFlow.mockResolvedValue({ ...FLOW, graph: { blocks: [start], lines: [] } })

      const res = await request(app).post('/3/tests').send({ sample: SAMPLE })

      expect(res.status).toBe(202)
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith(
        { ...FLOW, graph: { blocks: [start], lines: [] } },
        { userId: 1, trigger: { id: '', url: '', ...SAMPLE }, isTest: true }
      )
    })

    it('refuses an empty or too long sample ticket', async () => {
      const empty = await request(app)
        .post('/3/tests')
        .send({ sample: { subject: ' ' } })
      const long = await request(app)
        .post('/3/tests')
        .send({ sample: { body: 'x'.repeat(5001) } })

      expect(empty.status).toBe(400)
      expect(empty.body.error).toBe('Write a sample to test the flow with.')
      expect(long.status).toBe(400)
      expect(startFlowRun).not.toHaveBeenCalled()
    })

    it('returns 422 when the flow cannot run yet', async () => {
      getFlow.mockResolvedValue(FLOW)

      const res = await request(app).post('/3/tests').send({ sample: SAMPLE })

      expect(res.status).toBe(422)
    })

    it('returns 500 when the test cannot start', async () => {
      startFlowRun.mockRejectedValue(new Error('DB down'))

      const res = await request(app).post('/3/tests').send({ sample: SAMPLE })

      expect(res.status).toBe(500)
    })
  })

  describe('GET /:id/tests/:runId', () => {
    it('returns the test with what it waits for', async () => {
      getFlowRun.mockResolvedValue({ id: 11, status: 'waiting', isTest: true })
      findOpenFlowAsk.mockResolvedValue(ASK)

      const res = await request(app).get('/3/tests/11')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ run: { id: 11, status: 'waiting', isTest: true }, ask: ASK })
      expect(getFlowRun).toHaveBeenCalledTimes(1)
      expect(getFlowRun).toHaveBeenCalledWith(11, { flowId: 3, userId: 1, isTest: true })
      expect(findOpenFlowAsk).toHaveBeenCalledTimes(1)
      expect(findOpenFlowAsk).toHaveBeenCalledWith(11)
    })

    it('returns a test that waits for nothing', async () => {
      getFlowRun.mockResolvedValue({ id: 11, status: 'done', isTest: true })

      const res = await request(app).get('/3/tests/11')

      expect(res.body.ask).toBeNull()
      expect(findOpenFlowAsk).not.toHaveBeenCalled()
    })

    it('refuses a bad id and returns 404 for a test that is not there', async () => {
      getFlowRun.mockResolvedValue(null)

      const bad = await request(app).get('/3/tests/abc')
      const missing = await request(app).get('/3/tests/12')

      expect(bad.status).toBe(400)
      expect(missing.status).toBe(404)
    })

    it('returns 500 when the DB fails', async () => {
      getFlowRun.mockRejectedValue(new Error('boom'))

      const res = await request(app).get('/3/tests/11')

      expect(res.status).toBe(500)
    })
  })

  describe('DELETE /:id/tests', () => {
    it('stops the tests still running or waiting for an answer and clears their saved state', async () => {
      getFlow.mockResolvedValue(FLOW)
      stopLiveFlowTests.mockResolvedValue([11])

      const res = await request(app).delete('/3/tests')

      expect(res.status).toBe(200)
      expect(stopLiveFlowTests).toHaveBeenCalledTimes(1)
      expect(stopLiveFlowTests).toHaveBeenCalledWith(3, 1)
      expect(forgetFlowRuns).toHaveBeenCalledTimes(1)
      expect(forgetFlowRuns).toHaveBeenCalledWith([11])
    })

    it('returns 404 for a flow that is missing or not yours, and stops nothing', async () => {
      getFlow.mockResolvedValue(null)

      const res = await request(app).delete('/3/tests')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Flow not found.' })
      expect(getFlow).toHaveBeenCalledTimes(1)
      expect(getFlow).toHaveBeenCalledWith(3, 1)
      expect(stopLiveFlowTests).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      getFlow.mockResolvedValue(FLOW)
      stopLiveFlowTests.mockRejectedValue(new Error('boom'))

      const res = await request(app).delete('/3/tests')

      expect(res.status).toBe(500)
    })
  })

  describe('DELETE /:id', () => {
    it('deletes the flow and clears the saved state of its runs waiting for an answer', async () => {
      listWaitingFlowRunIds.mockResolvedValue([11, 12])
      deleteFlow.mockResolvedValue(true)

      const res = await request(app).delete('/3')

      expect(res.status).toBe(200)
      expect(listWaitingFlowRunIds).toHaveBeenCalledTimes(1)
      expect(listWaitingFlowRunIds).toHaveBeenCalledWith(3, 1)
      expect(deleteFlow).toHaveBeenCalledTimes(1)
      expect(deleteFlow).toHaveBeenCalledWith(3, 1)
      expect(forgetFlowRuns).toHaveBeenCalledTimes(1)
      expect(forgetFlowRuns).toHaveBeenCalledWith([11, 12])
    })

    it('returns 404 when the flow does not exist or is not owned', async () => {
      listWaitingFlowRunIds.mockResolvedValue([])
      deleteFlow.mockResolvedValue(false)

      const res = await request(app).delete('/3')

      expect(res.status).toBe(404)
      expect(forgetFlowRuns).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      deleteFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app).delete('/3')

      expect(res.status).toBe(500)
    })
  })
})

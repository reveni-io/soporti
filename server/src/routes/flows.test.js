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

const { listFlows, getFlow, createFlow, updateFlow, setFlowEnabled, deleteFlow } = await import('../db/flows.js')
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

describe('flows routes', () => {
  let app

  beforeEach(() => {
    vi.clearAllMocks()
    app = express()
    app.use(express.json())
    app.use((req, _res, next) => {
      req.user = { id: 1 }
      next()
    })
    app.use('/', flowsRouter)
  })

  describe('GET /', () => {
    it('returns the flows of the user', async () => {
      listFlows.mockResolvedValue([FLOW])

      const res = await request(app).get('/')

      expect(res.status).toBe(200)
      expect(res.body.flows).toEqual([FLOW])
      expect(listFlows).toHaveBeenCalledWith(1)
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
      updateFlow.mockResolvedValue({ ...FLOW, graph: READY_GRAPH })

      const res = await request(app).put('/3').send({ name: FLOW.name, graph: READY_GRAPH })

      expect(res.status).toBe(200)
      expect(updateFlow).toHaveBeenCalledTimes(1)
      expect(updateFlow).toHaveBeenCalledWith(3, 1, { name: FLOW.name, graph: READY_GRAPH, isReady: true })
    })

    it('saves a flow that cannot run yet so that it gets turned off', async () => {
      updateFlow.mockResolvedValue(FLOW)

      await request(app).put('/3').send({ name: FLOW.name, graph: EMPTY_GRAPH })

      expect(updateFlow).toHaveBeenCalledWith(3, 1, { name: FLOW.name, graph: EMPTY_GRAPH, isReady: false })
    })

    it('returns 404 when the flow does not exist or is not owned', async () => {
      updateFlow.mockResolvedValue(null)

      const res = await request(app).put('/3').send({ name: FLOW.name, graph: EMPTY_GRAPH })

      expect(res.status).toBe(404)
    })

    it('returns 500 when the DB fails', async () => {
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
      expect(setFlowEnabled).toHaveBeenCalledWith(3, 1, false)
    })

    it('returns 500 when the DB fails', async () => {
      getFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app).patch('/3').send({ enabled: true })

      expect(res.status).toBe(500)
    })
  })

  describe('DELETE /:id', () => {
    it('deletes the flow', async () => {
      deleteFlow.mockResolvedValue(true)

      const res = await request(app).delete('/3')

      expect(res.status).toBe(200)
      expect(deleteFlow).toHaveBeenCalledWith(3, 1)
    })

    it('returns 404 when the flow does not exist or is not owned', async () => {
      deleteFlow.mockResolvedValue(false)

      const res = await request(app).delete('/3')

      expect(res.status).toBe(404)
    })

    it('returns 500 when the DB fails', async () => {
      deleteFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app).delete('/3')

      expect(res.status).toBe(500)
    })
  })
})

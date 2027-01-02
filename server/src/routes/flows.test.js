import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import { INTEGRATION_PREFIX } from '../agent/sources.js'
import {
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_MAX_PER_USER,
  FLOW_NAME_MAX_LENGTH,
  FLOW_NOT_FOUND,
  FLOW_OUT_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_TICKET_MODE,
  FLOW_ZENDESK_TICKETS_BLOCK,
  INVALID_RUN_ID,
  LLM_CHANNEL_BOTS,
  RUN_NOT_FOUND,
} from '../constants.js'
import { supportInboxValuesFixture } from '../__fixtures__/zendesk-view.js'

vi.mock('../db/flows.js', () => {
  return {
    listFlows: vi.fn(),
    getFlow: vi.fn(),
    createFlow: vi.fn(),
    updateFlow: vi.fn(),
    setFlowEnabled: vi.fn(),
    deleteFlow: vi.fn(),
  }
})

vi.mock('../db/flow-runs.js', () => {
  return {
    getFlowRun: vi.fn(),
    listFlowRuns: vi.fn(),
    listLastFlowRuns: vi.fn(),
    listLiveFlowRunIds: vi.fn(),
    clearFlowRunContinued: vi.fn(),
    markFlowRunContinued: vi.fn(),
    stopFlowRun: vi.fn(),
    stopLiveFlowTests: vi.fn(),
    stopWaitingFlowRuns: vi.fn(),
  }
})

vi.mock('../db/flow-asks.js', () => ({ findOpenFlowAsk: vi.fn() }))
vi.mock('../llm/model.js', () => ({ isChannelConfigured: vi.fn() }))
vi.mock('../flows/run.js', () => ({ forgetFlowRuns: vi.fn(), startFlowRun: vi.fn() }))
vi.mock('../flows/poller.js', () => ({ hasRoomForRun: vi.fn(), trackRun: vi.fn() }))
vi.mock('../flows/triggers.js', () => ({ findTriggerSource: vi.fn() }))
vi.mock('../flows/templates.js', () => ({ listFlowTemplates: vi.fn() }))

const { listFlows, getFlow, createFlow, updateFlow, setFlowEnabled, deleteFlow } = await import('../db/flows.js')
const {
  clearFlowRunContinued,
  getFlowRun,
  listFlowRuns,
  listLastFlowRuns,
  listLiveFlowRunIds,
  markFlowRunContinued,
  stopFlowRun,
  stopLiveFlowTests,
  stopWaitingFlowRuns,
} = await import('../db/flow-runs.js')
const { isChannelConfigured } = await import('../llm/model.js')
const { findOpenFlowAsk } = await import('../db/flow-asks.js')
const { forgetFlowRuns, startFlowRun } = await import('../flows/run.js')
const { hasRoomForRun, trackRun } = await import('../flows/poller.js')
const { findTriggerSource } = await import('../flows/triggers.js')
const { listFlowTemplates } = await import('../flows/templates.js')
const { NoEmailMatchError } = await import('../flows/gmail-trigger.js')
const { TicketReferenceError } = await import('../zendesk/client.js')
const { default: flowsRouter } = await import('./flows.js')

const FLOW_BUSY = 'This flow already has 3 runs at work. Run it again when one of them ends.'
const FLOW_BUSY_TESTING = 'This flow already has 3 tests at work. Test it again when one of them ends.'
const NO_START = 'Add a block that starts the flow.'
const TICKET_UNREADABLE = 'Could not read that Zendesk ticket.'

describe('flows routes', () => {
  let app

  beforeEach(() => {
    vi.clearAllMocks()
    isChannelConfigured.mockResolvedValue(true)
    markFlowRunContinued.mockResolvedValue(true)
    hasRoomForRun.mockReturnValue(true)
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
      const template = {
        id: 'a1b2c3d4',
        name: 'Legal replies',
        about: 'Answers legal emails.',
        graph: { blocks: [], lines: [] },
      }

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
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }
      const other = { ...flow, id: 9 }
      const lastRun = {
        id: 11,
        status: FLOW_RUN_DONE,
        error: null,
        blockTitle: 'Slack message',
        startedAt: '2026-12-21T09:00:00.000Z',
      }

      listFlows.mockResolvedValue([flow, other])
      listLastFlowRuns.mockResolvedValue([{ ...lastRun, flowId: flow.id }])

      const res = await request(app).get('/')

      expect(res.status).toBe(200)
      expect(res.body.flows).toEqual([
        { ...flow, lastRun },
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
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue(flow)

      const res = await request(app).get('/3')

      expect(res.status).toBe(200)
      expect(res.body.flow).toEqual(flow)
    })

    it('returns 500 when the DB fails', async () => {
      getFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app).get('/3')

      expect(res.status).toBe(500)
    })
  })

  describe('POST /', () => {
    it('creates the flow with its name trimmed', async () => {
      const emptyGraph = { blocks: [], lines: [] }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: emptyGraph }

      createFlow.mockResolvedValue({ flow })

      const res = await request(app).post('/').send({ name: '  Urgent tickets to Slack ', graph: emptyGraph })

      expect(res.status).toBe(201)
      expect(res.body.flow).toEqual(flow)
      expect(createFlow).toHaveBeenCalledTimes(1)
      expect(createFlow).toHaveBeenCalledWith(1, { name: 'Urgent tickets to Slack', graph: emptyGraph })
    })

    it('refuses a new flow when its owner already has 20', async () => {
      const emptyGraph = { blocks: [], lines: [] }

      createFlow.mockResolvedValue({ limitReached: true })

      const res = await request(app).post('/').send({ name: 'Urgent tickets to Slack', graph: emptyGraph })

      expect(res.status).toBe(422)
      expect(res.body).toEqual({
        error: `You can have up to ${FLOW_MAX_PER_USER} flows. Delete one you no longer use to make another.`,
      })
      expect(createFlow).toHaveBeenCalledTimes(1)
      expect(createFlow).toHaveBeenCalledWith(1, { name: 'Urgent tickets to Slack', graph: emptyGraph })
    })

    it.each([
      [
        { name: ' ', graph: { blocks: [], lines: [] } },
        `The flow needs a name of up to ${FLOW_NAME_MAX_LENGTH} characters.`,
      ],
      [{ name: 'Flow', graph: { blocks: [] } }, 'The flow needs a list of blocks and a list of lines.'],
    ])('rejects an invalid flow (%#)', async (body, message) => {
      const res = await request(app).post('/').send(body)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe(message)
      expect(createFlow).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      createFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app)
        .post('/')
        .send({ name: 'Flow', graph: { blocks: [], lines: [] } })

      expect(res.status).toBe(500)
    })
  })

  describe('PUT /:id', () => {
    it('saves a flow that can run and leaves it on or off', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }
      const [start] = readyGraph.blocks
      const stored = {
        ...start,
        x: 0,
        title: 'Tickets',
        values: { mode: FLOW_TICKET_MODE, view: { title: 'Support inbox', id: '360001' } },
      }

      getFlow.mockResolvedValue({ ...flow, graph: { ...readyGraph, blocks: [stored] } })
      updateFlow.mockResolvedValue({ ...flow, graph: readyGraph })

      const res = await request(app).put('/3').send({ name: flow.name, graph: readyGraph })

      expect(res.status).toBe(200)
      expect(getFlow).toHaveBeenCalledTimes(1)
      expect(getFlow).toHaveBeenCalledWith(3, 1)
      expect(updateFlow).toHaveBeenCalledTimes(1)
      expect(updateFlow).toHaveBeenCalledWith(3, 1, {
        name: flow.name,
        graph: readyGraph,
        isReady: true,
        isTriggerChanged: false,
        receivedAt: expect.any(Date),
      })
    })

    it('saves a flow that cannot run yet so that it gets turned off', async () => {
      const emptyGraph = { blocks: [], lines: [] }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: emptyGraph }

      getFlow.mockResolvedValue(flow)
      updateFlow.mockResolvedValue(flow)

      const res = await request(app).put('/3').send({ name: flow.name, graph: emptyGraph })

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ flow: flow, turnedOff: false })
      expect(updateFlow).toHaveBeenCalledTimes(1)
      expect(updateFlow).toHaveBeenCalledWith(3, 1, {
        name: flow.name,
        graph: emptyGraph,
        isReady: false,
        isTriggerChanged: false,
        receivedAt: expect.any(Date),
      })
    })

    it('says the save did not turn off a flow that was on and is still complete', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: true, graph: readyGraph }

      getFlow.mockResolvedValue(flow)
      updateFlow.mockResolvedValue(flow)

      const res = await request(app).put('/3').send({ name: flow.name, graph: readyGraph })

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ flow, turnedOff: false })
    })

    it('says the save turned the flow off only when it was on and the change left it incomplete', async () => {
      const emptyGraph = { blocks: [], lines: [] }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: true, graph: emptyGraph }

      getFlow.mockResolvedValue(flow)
      updateFlow.mockResolvedValue({ ...flow, enabled: false })

      const res = await request(app).put('/3').send({ name: flow.name, graph: emptyGraph })

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ flow: { ...flow, enabled: false }, turnedOff: true })
    })

    it('restarts what the flow watches when its start block now watches something else', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }
      const [start] = readyGraph.blocks
      const otherView = { ...start, values: { ...start.values, view: { id: '360002', title: 'Refunds' } } }

      getFlow.mockResolvedValue({ ...flow, graph: readyGraph })
      updateFlow.mockResolvedValue(flow)

      const res = await request(app)
        .put('/3')
        .send({ name: flow.name, graph: { ...readyGraph, blocks: [otherView] } })

      expect(res.status).toBe(200)
      expect(updateFlow).toHaveBeenCalledTimes(1)
      expect(updateFlow).toHaveBeenCalledWith(3, 1, {
        name: flow.name,
        graph: { ...readyGraph, blocks: [otherView] },
        isReady: true,
        isTriggerChanged: true,
        receivedAt: expect.any(Date),
      })
    })

    it('returns 404 when the flow does not exist or is not owned', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue(null)

      const res = await request(app)
        .put('/3')
        .send({ name: flow.name, graph: { blocks: [], lines: [] } })

      expect(res.status).toBe(404)
      expect(updateFlow).not.toHaveBeenCalled()
    })

    it('returns 404 when the flow is deleted while it is saved', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValueOnce(flow).mockResolvedValueOnce(null)
      updateFlow.mockResolvedValue(null)

      const res = await request(app)
        .put('/3')
        .send({ name: flow.name, graph: { blocks: [], lines: [] } })

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: FLOW_NOT_FOUND })
    })

    it('keeps a save that arrived later and refuses an older one, so the editor does not say it saved', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: true, graph: { blocks: [], lines: [] } }
      const newer = { ...flow, name: 'Urgent tickets to Slack, checked' }

      getFlow.mockResolvedValueOnce(flow).mockResolvedValueOnce(newer)
      updateFlow.mockResolvedValue(null)

      const res = await request(app)
        .put('/3')
        .send({ name: flow.name, graph: { blocks: [], lines: [] } })

      expect(res.status).toBe(409)
      expect(res.body).toEqual({
        error:
          'This flow was saved from another tab or device at the same time. Reload the page to see that version, or make another change here to replace it.',
      })
      expect(getFlow).toHaveBeenCalledTimes(2)
      expect(getFlow.mock.calls).toEqual([
        [3, 1],
        [3, 1],
      ])
    })

    it('returns 500 when the DB fails', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue(flow)
      updateFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app)
        .put('/3')
        .send({ name: flow.name, graph: { blocks: [], lines: [] } })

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
      getFlow.mockResolvedValue({
        id: 3,
        name: 'Urgent tickets to Slack',
        enabled: false,
        graph: { blocks: [], lines: [] },
      })

      const res = await request(app).patch('/3').send({ enabled: true })

      expect(res.status).toBe(422)
      expect(res.body.error).toBe(NO_START)
      expect(setFlowEnabled).not.toHaveBeenCalled()
    })

    it('refuses to turn on a flow with an agent when Soporti has no LLM to run it', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }
      const agent = {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Triage',
        ref: 'triage',
        x: 0,
        y: 0,
        values: { prompt: 'Read it', sources: [], outputs: ['urgency'] },
      }

      getFlow.mockResolvedValue({ ...flow, graph: { ...readyGraph, blocks: [...readyGraph.blocks, agent] } })
      isChannelConfigured.mockResolvedValue(false)

      const res = await request(app).patch('/3').send({ enabled: true })

      expect(res.status).toBe(422)
      expect(res.body.error).toBe(
        'This flow has an agent or a bot, and Soporti has no LLM to run them. Ask an admin to set one up in /admin.'
      )
      expect(isChannelConfigured).toHaveBeenCalledTimes(1)
      expect(isChannelConfigured).toHaveBeenCalledWith(LLM_CHANNEL_BOTS)
      expect(setFlowEnabled).not.toHaveBeenCalled()
    })

    it('turns on a flow that can run, only while it still has the graph that was checked', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue({ ...flow, graph: readyGraph })
      setFlowEnabled.mockResolvedValue({ ...flow, graph: readyGraph, enabled: true })

      const res = await request(app).patch('/3').send({ enabled: true })

      expect(res.status).toBe(200)
      expect(res.body.flow.enabled).toBe(true)
      expect(setFlowEnabled).toHaveBeenCalledTimes(1)
      expect(setFlowEnabled).toHaveBeenCalledWith(3, 1, { enabled: true, checkedGraph: readyGraph })

      setFlowEnabled.mockResolvedValue(null)

      const changed = await request(app).patch('/3').send({ enabled: true })

      expect(changed.status).toBe(409)
      expect(changed.body).toEqual({ error: 'The flow changed while it was being turned on. Turn it on again.' })
      expect(getFlow.mock.calls.slice(-2)).toEqual([
        [3, 1],
        [3, 1],
      ])

      getFlow.mockResolvedValueOnce({ ...flow, graph: readyGraph }).mockResolvedValueOnce(null)

      const gone = await request(app).patch('/3').send({ enabled: true })

      expect(gone.status).toBe(404)
      expect(gone.body).toEqual({ error: FLOW_NOT_FOUND })
    })

    it('turns off a flow that cannot run', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue({ ...flow, enabled: true })
      setFlowEnabled.mockResolvedValue(flow)

      const res = await request(app).patch('/3').send({ enabled: false })

      expect(res.status).toBe(200)
      expect(setFlowEnabled).toHaveBeenCalledTimes(1)
      expect(setFlowEnabled).toHaveBeenCalledWith(3, 1, { enabled: false, checkedGraph: null })
    })

    it('stops the runs waiting for an answer when it turns the flow off, and closes what they asked', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue({ ...flow, enabled: true })
      setFlowEnabled.mockResolvedValue(flow)
      stopWaitingFlowRuns.mockResolvedValue([21, 22])

      const res = await request(app).patch('/3').send({ enabled: false })

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ flow })
      expect(stopWaitingFlowRuns).toHaveBeenCalledTimes(1)
      expect(stopWaitingFlowRuns).toHaveBeenCalledWith(3, 1)
      expect(forgetFlowRuns).toHaveBeenCalledTimes(1)
      expect(forgetFlowRuns).toHaveBeenCalledWith([21, 22])
    })

    it('stops no run when it turns a flow on, or when the flow to turn off is gone', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: readyGraph }

      getFlow.mockResolvedValue(flow)
      setFlowEnabled.mockResolvedValueOnce({ ...flow, enabled: true }).mockResolvedValueOnce(null)

      const turnedOn = await request(app).patch('/3').send({ enabled: true })
      const gone = await request(app).patch('/3').send({ enabled: false })

      expect(turnedOn.status).toBe(200)
      expect(gone.status).toBe(404)
      expect(stopWaitingFlowRuns).not.toHaveBeenCalled()
      expect(forgetFlowRuns).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      getFlow.mockRejectedValue(new Error('boom'))

      const res = await request(app).patch('/3').send({ enabled: true })

      expect(res.status).toBe(500)
    })
  })

  describe('GET /:id/runs', () => {
    it('returns the runs of the flow and its graph as it is now', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }

      getFlow.mockResolvedValue({
        id: 3,
        name: 'Urgent tickets to Slack',
        enabled: false,
        graph: { blocks: [], lines: [] },
      })
      listFlowRuns.mockResolvedValue({ graph: readyGraph, runs: [{ id: 11, status: FLOW_RUN_DONE, graph: null }] })

      const res = await request(app).get('/3/runs')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ graph: readyGraph, runs: [{ id: 11, status: FLOW_RUN_DONE, graph: null }] })
      expect(listFlowRuns).toHaveBeenCalledTimes(1)
      expect(listFlowRuns).toHaveBeenCalledWith(3, 1)
      expect(getFlow).toHaveBeenCalledTimes(1)
      expect(getFlow).toHaveBeenCalledWith(3, 1)
    })

    it('returns 404 for a flow that is missing or not yours, without reading runs', async () => {
      getFlow.mockResolvedValue(null)

      const res = await request(app).get('/3/runs')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: FLOW_NOT_FOUND })
      expect(listFlowRuns).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      getFlow.mockResolvedValue({
        id: 3,
        name: 'Urgent tickets to Slack',
        enabled: false,
        graph: { blocks: [], lines: [] },
      })
      listFlowRuns.mockRejectedValue(new Error('boom'))

      const res = await request(app).get('/3/runs')

      expect(res.status).toBe(500)
    })
  })

  describe('POST /:id/runs', () => {
    const readManual = vi.fn()

    it('refuses to start a run while the flow already has three at work, and starts one with two', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }

      getFlow.mockResolvedValue({ id: 3, name: 'Urgent tickets to Slack', enabled: true, graph: readyGraph })
      readManual.mockResolvedValue({ id: '48213' })
      startFlowRun.mockResolvedValue({ run: { id: 11, status: FLOW_RUN_RUNNING }, finished: Promise.resolve('ended') })
      hasRoomForRun.mockReturnValueOnce(false).mockReturnValueOnce(true)

      const busy = await request(app).post('/3/runs').send({ ticket: 48213 })
      const started = await request(app).post('/3/runs').send({ ticket: 48213 })

      expect(busy.status).toBe(409)
      expect(busy.body).toEqual({ error: FLOW_BUSY })
      expect(started.status).toBe(202)
      expect(hasRoomForRun.mock.calls).toEqual([
        [3, { isTest: false }],
        [3, { isTest: false }],
      ])
      expect(trackRun).toHaveBeenCalledTimes(1)
      expect(trackRun).toHaveBeenCalledWith(3, expect.any(Promise), { isTest: false })
      await expect(trackRun.mock.calls[0][1]).resolves.toBe('ended')
      expect(readManual.mock.calls).toEqual([
        [1, '48213', readyGraph.blocks[0]],
        [1, '48213', readyGraph.blocks[0]],
      ])
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith(
        { id: 3, name: 'Urgent tickets to Slack', enabled: true, graph: readyGraph },
        { userId: 1, trigger: { id: '48213' } }
      )
    })

    beforeEach(() => {
      findTriggerSource.mockReturnValue({
        needsTicket: true,
        unreadable: TICKET_UNREADABLE,
        readManual,
      })
    })

    it('runs the flow on the ticket and answers before it ends', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const trigger = { id: '48213', subject: 'My order arrived broken' }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue({ ...flow, graph: readyGraph })
      readManual.mockResolvedValue(trigger)
      startFlowRun.mockResolvedValue({ run: { id: 11, status: FLOW_RUN_RUNNING }, finished: Promise.resolve() })

      const res = await request(app).post('/3/runs').send({ ticket: 48213 })

      expect(res.status).toBe(202)
      expect(res.body.run).toEqual({ id: 11, status: FLOW_RUN_RUNNING })
      expect(findTriggerSource).toHaveBeenCalledTimes(1)
      expect(findTriggerSource).toHaveBeenCalledWith(readyGraph)
      expect(readManual).toHaveBeenCalledTimes(1)
      expect(readManual).toHaveBeenCalledWith(1, '48213', readyGraph.blocks[0])
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith({ ...flow, graph: readyGraph }, { userId: 1, trigger })
    })

    it('runs a flow that does not start from a ticket without one', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      findTriggerSource.mockReturnValue({ needsTicket: false, unreadable: 'No email.', readManual })
      getFlow.mockResolvedValue({ ...flow, graph: readyGraph })
      readManual.mockResolvedValue({ at: '2026-12-21T09:00:00.000Z', since: '' })
      startFlowRun.mockResolvedValue({ run: { id: 12, status: FLOW_RUN_RUNNING }, finished: Promise.resolve() })

      const res = await request(app).post('/3/runs').send({})

      expect(res.status).toBe(202)
      expect(readManual).toHaveBeenCalledTimes(1)
      expect(readManual).toHaveBeenCalledWith(1, '', readyGraph.blocks[0])
    })

    it('rejects a ticket reference that is too long', async () => {
      const res = await request(app)
        .post('/3/runs')
        .send({ ticket: 'x'.repeat(201) })

      expect(res.status).toBe(400)
      expect(getFlow).not.toHaveBeenCalled()
    })

    it('asks which ticket to run a flow that starts from tickets on', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue({
        ...flow,
        graph: {
          blocks: [
            {
              id: 'a',
              type: FLOW_ZENDESK_TICKETS_BLOCK,
              title: 'New tickets',
              ref: 'ticket',
              x: 48,
              y: 300,
              values: supportInboxValuesFixture,
            },
          ],
          lines: [],
        },
      })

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
      getFlow.mockResolvedValue({
        id: 3,
        name: 'Urgent tickets to Slack',
        enabled: false,
        graph: { blocks: [], lines: [] },
      })

      const res = await request(app).post('/3/runs').send({ ticket: '48213' })

      expect(res.status).toBe(422)
      expect(res.body.error).toBe(NO_START)
      expect(readManual).not.toHaveBeenCalled()
    })

    it('says when the ticket cannot be read', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

      getFlow.mockResolvedValue({
        ...flow,
        graph: {
          blocks: [
            {
              id: 'a',
              type: FLOW_ZENDESK_TICKETS_BLOCK,
              title: 'New tickets',
              ref: 'ticket',
              x: 48,
              y: 300,
              values: supportInboxValuesFixture,
            },
          ],
          lines: [],
        },
      })
      readManual.mockRejectedValue(Object.assign(new Error('Zendesk API failed (404)'), { status: 404 }))

      const res = await request(app).post('/3/runs').send({ ticket: '48213' })

      expect(res.status).toBe(422)
      expect(res.body.error).toBe(TICKET_UNREADABLE)
      expect(startFlowRun).not.toHaveBeenCalled()

      consoleError.mockRestore()
    })

    it('tells to reconnect when the connection that reads the ticket needs it, instead of blaming the ticket', async () => {
      const reconnect =
        'Zendesk rejected the credentials. Ask the owner of the flow to reconnect Zendesk in Settings → Connections.'
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }

      getFlow.mockResolvedValue({ id: 3, name: 'Urgent tickets to Slack', enabled: true, graph: readyGraph })
      readManual.mockRejectedValue(Object.assign(new Error(reconnect), { status: 401, needsReconnect: true }))

      const res = await request(app).post('/3/runs').send({ ticket: '48213' })

      expect(res.status).toBe(422)
      expect(res.body).toEqual({ error: reconnect })
      expect(startFlowRun).not.toHaveBeenCalled()
    })

    it('fails with a server error, not a bad ticket, when Zendesk is down or cannot be reached', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }

      getFlow.mockResolvedValue({ id: 3, name: 'Urgent tickets to Slack', enabled: true, graph: readyGraph })
      readManual
        .mockRejectedValueOnce(Object.assign(new Error('Zendesk API failed (503)'), { status: 503 }))
        .mockRejectedValueOnce(Object.assign(new Error('Zendesk API failed (429)'), { status: 429 }))
        .mockRejectedValueOnce(Object.assign(new Error('Gmail request failed (500).'), { isTemporary: true }))
        .mockRejectedValueOnce(new TypeError('fetch failed'))

      const answers = []

      for (let attempt = 0; attempt < 4; attempt++)
        answers.push(await request(app).post('/3/runs').send({ ticket: '48213' }))

      expect(answers.map(res => res.status)).toEqual([500, 500, 500, 500])
      expect(answers.map(res => res.body)).toEqual(Array(4).fill({ error: 'Failed to run the flow.' }))
      expect(startFlowRun).not.toHaveBeenCalled()

      consoleError.mockRestore()
    })

    it.each([
      ['no email matches the search of the flow', new NoEmailMatchError('No email matches "label:legal".'), ''],
      [
        'the ticket is from another Zendesk account',
        new TicketReferenceError('That ticket belongs to other.zendesk.com, but this connection is acme.zendesk.com.'),
        'https://other.zendesk.com/agent/tickets/48213',
      ],
    ])('says %s, with the reason', async (_case, refusal, ticket) => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      findTriggerSource.mockReturnValue({ needsTicket: false, unreadable: 'No email.', readManual })
      getFlow.mockResolvedValue({ ...flow, graph: readyGraph })
      readManual.mockRejectedValue(refusal)

      const res = await request(app).post('/3/runs').send({ ticket })

      expect(res.status).toBe(422)
      expect(res.body).toEqual({ error: refusal.message })
      expect(readManual).toHaveBeenCalledTimes(1)
      expect(readManual).toHaveBeenCalledWith(1, ticket, readyGraph.blocks[0])
      expect(startFlowRun).not.toHaveBeenCalled()
    })

    it('returns 500 when the run cannot start', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue({
        ...flow,
        graph: {
          blocks: [
            {
              id: 'a',
              type: FLOW_ZENDESK_TICKETS_BLOCK,
              title: 'New tickets',
              ref: 'ticket',
              x: 48,
              y: 300,
              values: supportInboxValuesFixture,
            },
          ],
          lines: [],
        },
      })
      readManual.mockResolvedValue({ id: '48213', subject: 'My order arrived broken' })
      startFlowRun.mockRejectedValue(new Error('boom'))

      const res = await request(app).post('/3/runs').send({ ticket: '48213' })

      expect(res.status).toBe(500)
    })
  })

  describe('POST /:id/runs/:runId/go-on', () => {
    it('refuses to go on while the flow already has three runs at work, before marking the run', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }

      getFlow.mockResolvedValue({ id: 3, name: 'Urgent tickets to Slack', enabled: true, graph: readyGraph })
      getFlowRun.mockResolvedValue({
        id: 11,
        status: FLOW_RUN_FAILED,
        trigger: { id: '48213' },
        steps: [
          { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '48213' } },
          { blockId: 'a', error: 'Down.' },
        ],
      })
      hasRoomForRun.mockReturnValue(false)

      const res = await request(app).post('/3/runs/11/go-on')

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: FLOW_BUSY })
      expect(hasRoomForRun).toHaveBeenCalledTimes(1)
      expect(hasRoomForRun).toHaveBeenCalledWith(3, { isTest: false })
      expect(trackRun).not.toHaveBeenCalled()
      expect(markFlowRunContinued).not.toHaveBeenCalled()
      expect(startFlowRun).not.toHaveBeenCalled()
    })

    it('starts a new run at the block that failed, with the same ticket and what came before', async () => {
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const trigger = { id: '48213', subject: 'My order arrived broken' }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue({ ...flow, graph: readyGraph })
      getFlowRun.mockResolvedValue({
        id: 11,
        status: FLOW_RUN_FAILED,
        trigger,
        steps: [
          { blockId: 'a', port: FLOW_OUT_PORT, values: trigger },
          { blockId: 'a', error: 'Down.' },
        ],
      })
      startFlowRun.mockResolvedValue({ run: { id: 12, status: FLOW_RUN_RUNNING }, finished: Promise.resolve('ended') })

      const res = await request(app).post('/3/runs/11/go-on')

      expect(res.status).toBe(202)
      expect(res.body.run).toEqual({ id: 12, status: FLOW_RUN_RUNNING })
      expect(trackRun).toHaveBeenCalledTimes(1)
      expect(trackRun).toHaveBeenCalledWith(3, expect.any(Promise), { isTest: false })
      await expect(trackRun.mock.calls[0][1]).resolves.toBe('ended')
      expect(getFlowRun).toHaveBeenCalledTimes(1)
      expect(getFlowRun).toHaveBeenCalledWith(11, { flowId: 3, userId: 1, isTest: false })
      expect(markFlowRunContinued).toHaveBeenCalledTimes(1)
      expect(markFlowRunContinued).toHaveBeenCalledWith(11, { flowId: 3, userId: 1 })
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith(
        { ...flow, graph: readyGraph },
        {
          userId: 1,
          trigger,
          start: {
            blockIds: ['a'],
            steps: [{ blockId: 'a', port: FLOW_OUT_PORT, values: trigger }],
            outputs: { ticket: trigger },
          },
        }
      )
    })

    it('refuses a bad id, a run that is not there and one that did not fail at a block', async () => {
      const failedRun = {
        id: 11,
        status: FLOW_RUN_FAILED,
        trigger: { id: '48213', subject: 'My order arrived broken' },
        steps: [
          { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '48213', subject: 'My order arrived broken' } },
          { blockId: 'a', error: 'Down.' },
        ],
      }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue({
        ...flow,
        graph: {
          blocks: [
            {
              id: 'a',
              type: FLOW_ZENDESK_TICKETS_BLOCK,
              title: 'New tickets',
              ref: 'ticket',
              x: 48,
              y: 300,
              values: supportInboxValuesFixture,
            },
          ],
          lines: [],
        },
      })
      getFlowRun.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...failedRun, status: FLOW_RUN_DONE })

      const bad = await request(app).post('/3/runs/x/go-on')

      expect(bad.status).toBe(400)
      expect(bad.body).toEqual({ error: INVALID_RUN_ID })

      const missing = await request(app).post('/3/runs/11/go-on')

      expect(missing.status).toBe(404)
      expect(missing.body).toEqual({ error: RUN_NOT_FOUND })

      const res = await request(app).post('/3/runs/11/go-on')

      expect(res.status).toBe(409)
      expect(res.body.error).toBe('Only a run that failed at a block can go on from it.')
      expect(startFlowRun).not.toHaveBeenCalled()
    })

    it('goes on only once from the same failed run', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      getFlow.mockResolvedValue({
        ...flow,
        graph: {
          blocks: [
            {
              id: 'a',
              type: FLOW_ZENDESK_TICKETS_BLOCK,
              title: 'New tickets',
              ref: 'ticket',
              x: 48,
              y: 300,
              values: supportInboxValuesFixture,
            },
          ],
          lines: [],
        },
      })
      getFlowRun.mockResolvedValue({
        id: 11,
        status: FLOW_RUN_FAILED,
        trigger: { id: '48213', subject: 'My order arrived broken' },
        steps: [
          { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '48213', subject: 'My order arrived broken' } },
          { blockId: 'a', error: 'Down.' },
        ],
      })
      markFlowRunContinued.mockResolvedValue(false)

      const res = await request(app).post('/3/runs/11/go-on')

      expect(res.status).toBe(409)
      expect(res.body.error).toBe('This run already went on from that block: open the newer run.')
      expect(startFlowRun).not.toHaveBeenCalled()
      expect(trackRun).toHaveBeenCalledTimes(1)
      expect(trackRun).toHaveBeenCalledWith(3, expect.any(Promise), { isTest: false })
      await expect(trackRun.mock.calls[0][1]).resolves.toBeUndefined()
    })

    it('lets the run go on again when the newer run could not start', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

      getFlow.mockResolvedValue({
        ...flow,
        graph: {
          blocks: [
            {
              id: 'a',
              type: FLOW_ZENDESK_TICKETS_BLOCK,
              title: 'New tickets',
              ref: 'ticket',
              x: 48,
              y: 300,
              values: supportInboxValuesFixture,
            },
          ],
          lines: [],
        },
      })
      getFlowRun.mockResolvedValue({
        id: 11,
        status: FLOW_RUN_FAILED,
        trigger: { id: '48213', subject: 'My order arrived broken' },
        steps: [
          { blockId: 'a', port: FLOW_OUT_PORT, values: { id: '48213', subject: 'My order arrived broken' } },
          { blockId: 'a', error: 'Down.' },
        ],
      })
      startFlowRun.mockRejectedValue(new Error('boom'))

      const res = await request(app).post('/3/runs/11/go-on')

      expect(res.status).toBe(500)
      expect(clearFlowRunContinued).toHaveBeenCalledTimes(1)
      expect(clearFlowRunContinued).toHaveBeenCalledWith(11, 1)
      expect(trackRun).toHaveBeenCalledTimes(1)
      expect(trackRun).toHaveBeenCalledWith(3, expect.any(Promise), { isTest: false })
      await expect(trackRun.mock.calls[0][1]).resolves.toBeNull()

      consoleError.mockRestore()
    })

    it('refuses a flow that cannot run, and returns 500 when it breaks', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

      getFlow
        .mockResolvedValueOnce({
          id: 3,
          name: 'Urgent tickets to Slack',
          enabled: false,
          graph: { blocks: [], lines: [] },
        })
        .mockRejectedValueOnce(new Error('boom'))

      expect((await request(app).post('/3/runs/11/go-on')).status).toBe(422)
      expect((await request(app).post('/3/runs/11/go-on')).status).toBe(500)
      expect(consoleError).toHaveBeenCalledTimes(1)
      expect(consoleError).toHaveBeenCalledWith('Failed to go on with a flow run:', expect.any(Error))

      consoleError.mockRestore()
    })
  })

  describe('POST /:id/runs/:runId/stop', () => {
    it('stops a run still running or waiting, closes what it asked and clears its saved state', async () => {
      const stopped = {
        id: 11,
        flowId: 3,
        status: FLOW_RUN_STOPPED,
        trigger: { id: '48213' },
        isTest: false,
        error: 'You stopped the run.',
      }

      stopFlowRun.mockResolvedValue(stopped)

      const res = await request(app).post('/3/runs/11/stop')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ run: stopped })
      expect(stopFlowRun).toHaveBeenCalledTimes(1)
      expect(stopFlowRun).toHaveBeenCalledWith(11, { flowId: 3, userId: 1 })
      expect(forgetFlowRuns).toHaveBeenCalledTimes(1)
      expect(forgetFlowRuns).toHaveBeenCalledWith([11])
    })

    it('says when the run already ended, and returns 404 for a run that is missing or not yours', async () => {
      const ended = { id: 11, flowId: 3, status: FLOW_RUN_DONE, trigger: { id: '48213' }, isTest: false }

      stopFlowRun.mockResolvedValue(null)
      getFlowRun.mockResolvedValueOnce(ended).mockResolvedValueOnce(null)

      const alreadyEnded = await request(app).post('/3/runs/11/stop')
      const missing = await request(app).post('/3/runs/12/stop')

      expect(alreadyEnded.status).toBe(409)
      expect(alreadyEnded.body).toEqual({ error: 'This run already ended, so there is nothing to stop.' })
      expect(missing.status).toBe(404)
      expect(missing.body).toEqual({ error: RUN_NOT_FOUND })
      expect(getFlowRun).toHaveBeenCalledTimes(2)
      expect(getFlowRun.mock.calls).toEqual([
        [11, { flowId: 3, userId: 1, isTest: false }],
        [12, { flowId: 3, userId: 1, isTest: false }],
      ])
      expect(forgetFlowRuns).not.toHaveBeenCalled()
    })

    it('refuses a bad run id, and returns 500 when the DB fails', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

      stopFlowRun.mockRejectedValue(new Error('boom'))

      const invalid = await request(app).post('/3/runs/abc/stop')
      const failed = await request(app).post('/3/runs/11/stop')

      expect(invalid.status).toBe(400)
      expect(invalid.body).toEqual({ error: INVALID_RUN_ID })
      expect(failed.status).toBe(500)
      expect(failed.body).toEqual({ error: 'Failed to stop the run.' })
      expect(stopFlowRun).toHaveBeenCalledTimes(1)
      expect(stopFlowRun).toHaveBeenCalledWith(11, { flowId: 3, userId: 1 })

      consoleError.mockRestore()
    })
  })

  describe('POST /:id/tests', () => {
    const readSample = vi.fn(sample => ({ id: '', url: '', ...sample }))

    beforeEach(() => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }

      findTriggerSource.mockReturnValue({ needsSample: true, readSample })
      getFlow.mockResolvedValue({
        ...flow,
        graph: {
          blocks: [
            {
              id: 'a',
              type: FLOW_ZENDESK_TICKETS_BLOCK,
              title: 'New tickets',
              ref: 'ticket',
              x: 48,
              y: 300,
              values: supportInboxValuesFixture,
            },
          ],
          lines: [],
        },
      })
      stopLiveFlowTests.mockResolvedValue([9])
      startFlowRun.mockResolvedValue({
        run: { id: 11, status: FLOW_RUN_RUNNING, isTest: true },
        finished: Promise.resolve(),
      })
    })

    it('stops the last test waiting for an answer and tests the flow on the sample ticket', async () => {
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }
      const sample = { subject: 'My order arrived broken', customer: 'Alex', body: 'The box was crushed.' }

      const res = await request(app)
        .post('/3/tests')
        .send({ sample: { ...sample, subject: '  My order arrived broken ' } })

      expect(res.status).toBe(202)
      expect(res.body.run).toEqual({ id: 11, status: FLOW_RUN_RUNNING, isTest: true })
      expect(stopLiveFlowTests).toHaveBeenCalledTimes(1)
      expect(stopLiveFlowTests).toHaveBeenCalledWith(3, 1)
      expect(forgetFlowRuns).toHaveBeenCalledTimes(1)
      expect(forgetFlowRuns).toHaveBeenCalledWith([9])
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith(
        {
          ...flow,
          graph: {
            blocks: [
              {
                id: 'a',
                type: FLOW_ZENDESK_TICKETS_BLOCK,
                title: 'New tickets',
                ref: 'ticket',
                x: 48,
                y: 300,
                values: supportInboxValuesFixture,
              },
            ],
            lines: [],
          },
        },
        { userId: 1, trigger: { id: '', url: '', ...sample }, isTest: true }
      )
    })

    it('counts a test in the tests at work of its flow, not in its runs, and refuses it, keeping the last test, while there are three', async () => {
      startFlowRun.mockResolvedValue({
        run: { id: 11, status: FLOW_RUN_RUNNING, isTest: true },
        finished: Promise.resolve('ended'),
      })
      hasRoomForRun.mockReturnValueOnce(false).mockReturnValueOnce(true)

      const busy = await request(app)
        .post('/3/tests')
        .send({ sample: { body: 'The box was crushed.' } })
      const started = await request(app)
        .post('/3/tests')
        .send({ sample: { body: 'The box was crushed.' } })

      expect(busy.status).toBe(409)
      expect(busy.body).toEqual({ error: FLOW_BUSY_TESTING })
      expect(started.status).toBe(202)
      expect(hasRoomForRun.mock.calls).toEqual([
        [3, { isTest: true }],
        [3, { isTest: true }],
      ])
      expect(stopLiveFlowTests).toHaveBeenCalledTimes(1)
      expect(stopLiveFlowTests).toHaveBeenCalledWith(3, 1)
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), {
        userId: 1,
        trigger: { id: '', url: '', subject: '', customer: '', body: 'The box was crushed.' },
        isTest: true,
      })
      expect(trackRun).toHaveBeenCalledTimes(1)
      expect(trackRun).toHaveBeenCalledWith(3, expect.any(Promise), { isTest: true })
      await expect(trackRun.mock.calls[0][1]).resolves.toBe('ended')
    })

    it('takes its place among the tests at work before it stops the last test, so no other test can take it meanwhile', async () => {
      let stopped

      stopLiveFlowTests.mockReturnValue(new Promise(resolve => (stopped = resolve)))

      const testing = request(app)
        .post('/3/tests')
        .send({ sample: { body: 'The box was crushed.' } })
        .then(res => res)

      await vi.waitFor(() => expect(stopLiveFlowTests).toHaveBeenCalledTimes(1))
      expect(stopLiveFlowTests).toHaveBeenCalledWith(3, 1)

      expect(trackRun).toHaveBeenCalledTimes(1)
      expect(trackRun).toHaveBeenCalledWith(3, expect.any(Promise), { isTest: true })
      expect(startFlowRun).not.toHaveBeenCalled()

      stopped([9])

      expect((await testing).status).toBe(202)
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }), {
        userId: 1,
        trigger: { id: '', url: '', subject: '', customer: '', body: 'The box was crushed.' },
        isTest: true,
      })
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
      const readyGraph = {
        blocks: [
          {
            id: 'a',
            type: FLOW_ZENDESK_TICKETS_BLOCK,
            title: 'New tickets',
            ref: 'ticket',
            x: 48,
            y: 300,
            values: supportInboxValuesFixture,
          },
        ],
        lines: [],
      }
      const flow = { id: 3, name: 'Urgent tickets to Slack', enabled: false, graph: { blocks: [], lines: [] } }
      const sample = { subject: 'My order arrived broken', customer: 'Alex', body: 'The box was crushed.' }
      const start = { ...readyGraph.blocks[0], values: { mode: FLOW_TICKET_MODE } }

      getFlow.mockResolvedValue({ ...flow, graph: { blocks: [start], lines: [] } })

      const res = await request(app).post('/3/tests').send({ sample: sample })

      expect(res.status).toBe(202)
      expect(startFlowRun).toHaveBeenCalledTimes(1)
      expect(startFlowRun).toHaveBeenCalledWith(
        { ...flow, graph: { blocks: [start], lines: [] } },
        { userId: 1, trigger: { id: '', url: '', ...sample }, isTest: true }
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
      getFlow.mockResolvedValue({
        id: 3,
        name: 'Urgent tickets to Slack',
        enabled: false,
        graph: { blocks: [], lines: [] },
      })

      const res = await request(app)
        .post('/3/tests')
        .send({ sample: { subject: 'My order arrived broken', customer: 'Alex', body: 'The box was crushed.' } })

      expect(res.status).toBe(422)
    })

    it('returns 500 when the test cannot start', async () => {
      startFlowRun.mockRejectedValue(new Error('DB down'))

      const res = await request(app)
        .post('/3/tests')
        .send({ sample: { subject: 'My order arrived broken', customer: 'Alex', body: 'The box was crushed.' } })

      expect(res.status).toBe(500)
    })
  })

  describe('GET /:id/tests/:runId', () => {
    it('returns the test with what it waits for', async () => {
      const ask = { id: 21, runId: 11, kind: FLOW_APPROVAL_BLOCK, title: 'You say yes', text: 'Send it?' }

      getFlowRun.mockResolvedValue({ id: 11, status: FLOW_RUN_WAITING, isTest: true })
      findOpenFlowAsk.mockResolvedValue(ask)

      const res = await request(app).get('/3/tests/11')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ run: { id: 11, status: FLOW_RUN_WAITING, isTest: true }, ask: ask })
      expect(getFlowRun).toHaveBeenCalledTimes(1)
      expect(getFlowRun).toHaveBeenCalledWith(11, { flowId: 3, userId: 1, isTest: true })
      expect(findOpenFlowAsk).toHaveBeenCalledTimes(1)
      expect(findOpenFlowAsk).toHaveBeenCalledWith(11, 1)
    })

    it('returns a test that waits for nothing', async () => {
      getFlowRun.mockResolvedValue({ id: 11, status: FLOW_RUN_DONE, isTest: true })

      const res = await request(app).get('/3/tests/11')

      expect(res.body.ask).toBeNull()
      expect(findOpenFlowAsk).not.toHaveBeenCalled()
    })

    it('refuses a bad id and returns 404 for a test that is not there', async () => {
      getFlowRun.mockResolvedValue(null)

      const bad = await request(app).get('/3/tests/abc')
      const missing = await request(app).get('/3/tests/12')

      expect(bad.status).toBe(400)
      expect(bad.body).toEqual({ error: 'Invalid test ID.' })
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
      getFlow.mockResolvedValue({
        id: 3,
        name: 'Urgent tickets to Slack',
        enabled: false,
        graph: { blocks: [], lines: [] },
      })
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
      expect(res.body).toEqual({ error: FLOW_NOT_FOUND })
      expect(getFlow).toHaveBeenCalledTimes(1)
      expect(getFlow).toHaveBeenCalledWith(3, 1)
      expect(stopLiveFlowTests).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      getFlow.mockResolvedValue({
        id: 3,
        name: 'Urgent tickets to Slack',
        enabled: false,
        graph: { blocks: [], lines: [] },
      })
      stopLiveFlowTests.mockRejectedValue(new Error('boom'))

      const res = await request(app).delete('/3/tests')

      expect(res.status).toBe(500)
    })
  })

  describe('DELETE /:id', () => {
    it('deletes the flow and clears the saved state of its runs still running or waiting for an answer', async () => {
      listLiveFlowRunIds.mockResolvedValue([11, 12])
      deleteFlow.mockResolvedValue(true)

      const res = await request(app).delete('/3')

      expect(res.status).toBe(200)
      expect(listLiveFlowRunIds).toHaveBeenCalledTimes(1)
      expect(listLiveFlowRunIds).toHaveBeenCalledWith(3, 1)
      expect(deleteFlow).toHaveBeenCalledTimes(1)
      expect(deleteFlow).toHaveBeenCalledWith(3, 1)
      expect(forgetFlowRuns).toHaveBeenCalledTimes(1)
      expect(forgetFlowRuns).toHaveBeenCalledWith([11, 12])
    })

    it('returns 404 when the flow does not exist or is not owned', async () => {
      listLiveFlowRunIds.mockResolvedValue([])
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

describe('flows routes with an API key', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('refuses every flow route, so a key cannot make, turn on, run or delete a flow', async () => {
    const keyApp = express()

    keyApp.use(express.json())
    keyApp.use((req, _res, next) => {
      req.user = { id: 1 }
      req.apiKey = { id: 9, sources: [`${INTEGRATION_PREFIX}notion`] }
      next()
    })
    keyApp.use('/', flowsRouter)

    const responses = await Promise.all([
      request(keyApp).get('/'),
      request(keyApp)
        .post('/')
        .send({ name: 'Flow', graph: { blocks: [], lines: [] } }),
      request(keyApp).patch('/3').send({ enabled: true }),
      request(keyApp).post('/3/runs').send({}),
      request(keyApp).post('/3/tests').send({}),
      request(keyApp).delete('/3'),
    ])

    for (const res of responses) {
      expect(res.status).toBe(403)
      expect(res.body).toEqual({ error: 'API keys cannot manage or run flows.' })
    }

    expect(listFlows).not.toHaveBeenCalled()
    expect(createFlow).not.toHaveBeenCalled()
    expect(setFlowEnabled).not.toHaveBeenCalled()
    expect(startFlowRun).not.toHaveBeenCalled()
    expect(deleteFlow).not.toHaveBeenCalled()
  })
})

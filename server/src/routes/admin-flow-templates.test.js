import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import { FLOW_SCHEDULE_BLOCK } from '../constants.js'

vi.mock('../db/flows.js', () => ({ getFlow: vi.fn() }))
vi.mock('../flows/templates.js', () => ({ addFlowTemplate: vi.fn(), removeFlowTemplate: vi.fn() }))

const { getFlow } = await import('../db/flows.js')
const { addFlowTemplate, removeFlowTemplate } = await import('../flows/templates.js')
const { default: router } = await import('./admin-flow-templates.js')

describe('admin flow templates routes', () => {
  let app

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    app = express()
    app.use(express.json())
    app.use((req, _res, next) => {
      req.user = { id: 1 }
      next()
    })
    app.use('/', router)
  })

  describe('POST /', () => {
    it('shares a copy of one of your flows with everyone', async () => {
      const graph = { blocks: [{ id: 'a', type: FLOW_SCHEDULE_BLOCK }], lines: [] }
      const template = { id: 'a1b2c3d4', name: 'Legal replies', about: 'Answers legal emails.', graph }

      getFlow.mockResolvedValue({ id: 3, name: 'Legal replies', graph })
      addFlowTemplate.mockResolvedValue(template)

      const res = await request(app).post('/').send({ flowId: 3, about: '  Answers legal emails. ' })

      expect(res.status).toBe(201)
      expect(res.body).toEqual({ template })
      expect(getFlow).toHaveBeenCalledTimes(1)
      expect(getFlow).toHaveBeenCalledWith(3, 1)
      expect(addFlowTemplate).toHaveBeenCalledTimes(1)
      expect(addFlowTemplate).toHaveBeenCalledWith({
        name: 'Legal replies',
        about: 'Answers legal emails.',
        graph,
      })
    })

    it('asks for one of your flows and what it does', async () => {
      const noFlow = await request(app).post('/').send({ flowId: 'x', about: 'Answers.' })
      const noAbout = await request(app).post('/').send({ flowId: 3, about: ' ' })

      expect(noFlow.status).toBe(400)
      expect(noFlow.body.error).toBe('Say which of your flows to share.')
      expect(noAbout.status).toBe(400)
      expect(noAbout.body.error).toBe('Say what the flow does in up to 200 characters.')
      expect(getFlow).not.toHaveBeenCalled()
    })

    it('returns 404 for a flow that is not yours and 500 when saving fails', async () => {
      getFlow.mockResolvedValueOnce(null).mockResolvedValueOnce({
        id: 3,
        name: 'Legal replies',
        graph: { blocks: [{ id: 'a', type: FLOW_SCHEDULE_BLOCK }], lines: [] },
      })
      addFlowTemplate.mockRejectedValue(new Error('down'))

      const missing = await request(app).post('/').send({ flowId: 9, about: 'Answers.' })
      const failed = await request(app).post('/').send({ flowId: 3, about: 'Answers.' })

      expect(missing.status).toBe(404)
      expect(failed.status).toBe(500)
      expect(failed.body.error).toBe('Failed to share the flow.')
    })
  })

  describe('DELETE /:id', () => {
    it('deletes a template, or says it does not exist, its id is wrong or it failed', async () => {
      removeFlowTemplate
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false)
        .mockRejectedValueOnce(new Error('down'))

      const deleted = await request(app).delete('/a1b2c3d4')
      const missing = await request(app).delete('/ffffffff')
      const failed = await request(app).delete('/a1b2c3d4')
      const invalid = await request(app).delete('/nope')

      expect([deleted.status, missing.status, failed.status, invalid.status]).toEqual([204, 404, 500, 400])
      expect(removeFlowTemplate).toHaveBeenCalledTimes(3)
      expect(removeFlowTemplate.mock.calls).toEqual([['a1b2c3d4'], ['ffffffff'], ['a1b2c3d4']])
    })
  })
})

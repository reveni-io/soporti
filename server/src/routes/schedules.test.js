import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'

vi.mock('../db/schedules.js', () => ({
  listSchedules: vi.fn(),
  getSchedule: vi.fn(),
  countSchedules: vi.fn(),
  createSchedule: vi.fn(),
  updateSchedule: vi.fn(),
  setSchedulePaused: vi.fn(),
  deleteSchedule: vi.fn(),
}))
vi.mock('../llm/model.js', () => ({ isConfigured: vi.fn() }))
vi.mock('../schedules/manual-run.js', () => ({ startManualRun: vi.fn() }))

const {
  listSchedules,
  getSchedule,
  countSchedules,
  createSchedule,
  updateSchedule,
  setSchedulePaused,
  deleteSchedule,
} = await import('../db/schedules.js')
const { isConfigured } = await import('../llm/model.js')
const { startManualRun } = await import('../schedules/manual-run.js')
const { trackScheduleRun } = await import('../schedules/run-tracker.js')
const { default: schedulesRoute } = await import('./schedules.js')

const DAILY_BODY = {
  question: 'Failed payments in the last 24h',
  sources: ['yolo'],
  profile: 'support',
  frequency: 'daily',
  minute: 0,
  hour: 9,
  timezone: 'Europe/Madrid',
}

const STORED_SCHEDULE = {
  id: 3,
  userId: 1,
  question: 'Failed payments in the last 24h',
  frequency: 'daily',
  minute: 0,
  hour: 9,
  weekday: null,
  monthDay: null,
  timezone: 'Europe/Madrid',
  paused: false,
  nextRunAt: new Date('2030-01-01T08:00:00Z'),
}

function holdRun(scheduleId) {
  let release
  const finished = trackScheduleRun(scheduleId, () => new Promise(resolve => (release = resolve)))
  return async () => {
    release()
    await finished
  }
}

describe('schedules routes', () => {
  let app
  let conversationStore

  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    countSchedules.mockResolvedValue(0)
    createSchedule.mockImplementation(async (userId, schedule) => ({ id: 1, ...schedule }))
    app = express()
    app.use(express.json({ limit: '2mb' }))
    app.use((req, _res, next) => {
      req.user = { id: 1 }
      next()
    })
    conversationStore = { listScheduleRuns: vi.fn() }
    app.use('/', schedulesRoute(conversationStore))
  })

  describe('GET /', () => {
    it('returns the schedules of the user', async () => {
      listSchedules.mockResolvedValue([{ id: 1, question: 'Failed payments' }])

      const res = await request(app).get('/')

      expect(res.status).toBe(200)
      expect(res.body.schedules).toEqual([{ id: 1, question: 'Failed payments', running: false }])
      expect(listSchedules).toHaveBeenCalledTimes(1)
      expect(listSchedules).toHaveBeenCalledWith(1)
    })

    it('marks the schedules that are running right now', async () => {
      listSchedules.mockResolvedValue([{ id: 1 }, { id: 2 }])
      const release = holdRun(2)

      const res = await request(app).get('/')
      await release()

      expect(res.body.schedules).toEqual([
        { id: 1, running: false },
        { id: 2, running: true },
      ])
    })

    it('returns 500 when the DB fails', async () => {
      listSchedules.mockRejectedValue(new Error('boom'))

      const res = await request(app).get('/')

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Failed to list the scheduled queries.')
    })
  })

  describe('POST /', () => {
    it('creates a daily schedule and computes its next run', async () => {
      const res = await request(app).post('/').send(DAILY_BODY)

      expect(res.status).toBe(201)
      const [userId, schedule] = createSchedule.mock.calls[0]
      expect(userId).toBe(1)
      expect(schedule).toMatchObject({
        question: 'Failed payments in the last 24h',
        sources: ['yolo'],
        profile: 'support',
        frequency: 'daily',
        minute: 0,
        hour: 9,
        weekday: null,
        monthDay: null,
        timezone: 'Europe/Madrid',
      })
      expect(schedule.nextRunAt.getTime()).toBeGreaterThan(Date.now())
    })

    it('stores the trimmed name and no name when it is left blank', async () => {
      await request(app)
        .post('/')
        .send({ ...DAILY_BODY, title: '  Payments digest  ' })
      await request(app)
        .post('/')
        .send({ ...DAILY_BODY, title: '   ' })

      expect(createSchedule).toHaveBeenCalledTimes(2)
      expect(createSchedule.mock.calls[0][1].title).toBe('Payments digest')
      expect(createSchedule.mock.calls[1][1].title).toBeNull()
    })

    it('rejects a name over the length limit', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, title: 'x'.repeat(81) })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('The name is too long (max 80 characters).')
      expect(createSchedule).not.toHaveBeenCalled()
    })

    it('rejects a name that is not text', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, title: 42 })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('The name must be text.')
    })

    it('creates a schedule that runs on weekdays only', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, frequency: 'weekdays' })

      expect(res.status).toBe(201)
      const [, schedule] = createSchedule.mock.calls[0]
      expect(schedule).toMatchObject({ frequency: 'weekdays', hour: 9, minute: 0, weekday: null })
      expect([0, 6]).not.toContain(schedule.nextRunAt.getUTCDay())
      expect(res.body.schedule.running).toBe(false)
    })

    it('trims the question', async () => {
      await request(app)
        .post('/')
        .send({ ...DAILY_BODY, question: '  Failed payments  ' })

      expect(createSchedule.mock.calls[0][1].question).toBe('Failed payments')
    })

    it('stores an hourly schedule without an hour', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, frequency: 'hourly', minute: 30, hour: undefined })

      expect(res.status).toBe(201)
      expect(createSchedule.mock.calls[0][1]).toMatchObject({ frequency: 'hourly', minute: 30, hour: null })
    })

    it('requires a weekday for a weekly schedule', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, frequency: 'weekly' })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/weekday/i)
      expect(createSchedule).not.toHaveBeenCalled()
    })

    it('requires a day of the month for a monthly schedule', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, frequency: 'monthly', monthDay: 31 })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/between 1 and 28/i)
    })

    it('rejects an empty question', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, question: '   ' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('A question is required.')
    })

    it('rejects a question over the length limit', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, question: 'x'.repeat(150_001) })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/too long/i)
    })

    it('rejects sources that are not a list of names', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, sources: 'yolo' })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/sources/i)
    })

    it('rejects an unknown profile', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, profile: 'wizard' })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/profile/i)
    })

    it('rejects an unknown frequency', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, frequency: 'every-minute' })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/frequency/i)
    })

    it('rejects a minute outside 0-59', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, minute: 60 })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/minute/i)
    })

    it('rejects an hour outside 0-23', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, hour: 24 })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/hour/i)
    })

    it('rejects an invalid time zone', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, timezone: 'Mars/Olympus' })

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(/time zone/i)
    })

    it('refuses to create more schedules than the limit allows', async () => {
      countSchedules.mockResolvedValue(20)

      const res = await request(app).post('/').send(DAILY_BODY)

      expect(res.status).toBe(422)
      expect(res.body.error).toMatch(/20 scheduled queries/)
      expect(createSchedule).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      createSchedule.mockRejectedValue(new Error('boom'))

      const res = await request(app).post('/').send(DAILY_BODY)

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Failed to create the scheduled query.')
    })
  })

  describe('PUT /:id', () => {
    it('rejects a non-numeric id', async () => {
      const res = await request(app).put('/nope').send(DAILY_BODY)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Invalid schedule ID.')
      expect(updateSchedule).not.toHaveBeenCalled()
    })

    it('updates the schedule of the user and recomputes its next run', async () => {
      updateSchedule.mockImplementation(async (id, userId, schedule) => ({ id, ...schedule }))

      const res = await request(app)
        .put('/3')
        .send({ ...DAILY_BODY, question: '  Open PRs  ', frequency: 'weekly', weekday: 5, hour: 8, minute: 30 })

      expect(res.status).toBe(200)
      expect(updateSchedule).toHaveBeenCalledTimes(1)
      const [id, userId, schedule] = updateSchedule.mock.calls[0]
      expect(id).toBe(3)
      expect(userId).toBe(1)
      expect(schedule).toMatchObject({
        question: 'Open PRs',
        sources: ['yolo'],
        profile: 'support',
        frequency: 'weekly',
        minute: 30,
        hour: 8,
        weekday: 5,
        monthDay: null,
        timezone: 'Europe/Madrid',
      })
      expect(schedule.nextRunAt.getTime()).toBeGreaterThan(Date.now())
      expect(schedule).not.toHaveProperty('lastRunAt')
      expect(schedule).not.toHaveProperty('lastStatus')
      expect(res.body.schedule).toMatchObject({ id: 3, question: 'Open PRs', frequency: 'weekly' })
    })

    it('does not count the update against the schedule limit', async () => {
      countSchedules.mockResolvedValue(20)
      updateSchedule.mockResolvedValue({ id: 3 })

      const res = await request(app).put('/3').send(DAILY_BODY)

      expect(res.status).toBe(200)
      expect(countSchedules).not.toHaveBeenCalled()
    })

    it('rejects invalid input with the same message as the creation', async () => {
      const res = await request(app)
        .put('/3')
        .send({ ...DAILY_BODY, frequency: 'weekly' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Weekday must be an integer between 0 (Sunday) and 6 (Saturday).')
      expect(updateSchedule).not.toHaveBeenCalled()
    })

    it('returns 404 when the schedule does not exist or is not owned', async () => {
      updateSchedule.mockResolvedValue(null)

      const res = await request(app).put('/3').send(DAILY_BODY)

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Scheduled query not found.')
    })

    it('returns 500 when the DB fails', async () => {
      updateSchedule.mockRejectedValue(new Error('boom'))

      const res = await request(app).put('/3').send(DAILY_BODY)

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Failed to update the scheduled query.')
    })
  })

  describe('PATCH /:id', () => {
    it('rejects a non-numeric id', async () => {
      const res = await request(app).patch('/nope').send({ paused: true })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Invalid schedule ID.')
      expect(setSchedulePaused).not.toHaveBeenCalled()
    })

    it('rejects a paused value that is not a boolean', async () => {
      const res = await request(app).patch('/3').send({ paused: 'yes' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Paused must be true or false.')
      expect(setSchedulePaused).not.toHaveBeenCalled()
    })

    it('pauses a schedule and keeps its next run', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      setSchedulePaused.mockImplementation(async (id, userId, changes) => ({ id, ...changes }))

      const res = await request(app).patch('/3').send({ paused: true })

      expect(res.status).toBe(200)
      expect(getSchedule).toHaveBeenCalledWith(3, 1)
      expect(setSchedulePaused).toHaveBeenCalledTimes(1)
      expect(setSchedulePaused).toHaveBeenCalledWith(3, 1, { paused: true, nextRunAt: STORED_SCHEDULE.nextRunAt })
      expect(res.body.schedule).toMatchObject({ id: 3, paused: true, running: false })
    })

    it('resumes a schedule from its next upcoming run', async () => {
      getSchedule.mockResolvedValue({ ...STORED_SCHEDULE, paused: true, nextRunAt: new Date('2020-01-01T08:00:00Z') })
      setSchedulePaused.mockImplementation(async (id, userId, changes) => ({ id, ...changes }))

      const res = await request(app).patch('/3').send({ paused: false })

      expect(res.status).toBe(200)
      const [, , changes] = setSchedulePaused.mock.calls[0]
      expect(changes.paused).toBe(false)
      expect(changes.nextRunAt.getTime()).toBeGreaterThan(Date.now())
    })

    it('returns 404 when the schedule does not exist or is not owned', async () => {
      getSchedule.mockResolvedValue(null)

      const res = await request(app).patch('/3').send({ paused: true })

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Scheduled query not found.')
      expect(setSchedulePaused).not.toHaveBeenCalled()
    })

    it('returns 404 when the schedule disappears before it is updated', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      setSchedulePaused.mockResolvedValue(null)

      const res = await request(app).patch('/3').send({ paused: true })

      expect(res.status).toBe(404)
    })

    it('returns 500 when the DB fails', async () => {
      getSchedule.mockRejectedValue(new Error('boom'))

      const res = await request(app).patch('/3').send({ paused: true })

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Failed to update the scheduled query.')
    })
  })

  describe('POST /:id/run', () => {
    beforeEach(() => {
      isConfigured.mockResolvedValue(true)
    })

    it('starts a run of the schedule and answers before it finishes', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)

      const res = await request(app).post('/3/run')

      expect(res.status).toBe(202)
      expect(res.body).toEqual({ running: true })
      expect(getSchedule).toHaveBeenCalledWith(3, 1)
      expect(startManualRun).toHaveBeenCalledTimes(1)
      expect(startManualRun).toHaveBeenCalledWith(STORED_SCHEDULE, conversationStore)
    })

    it('refuses to start a second run while one is in progress', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      const release = holdRun(3)

      const res = await request(app).post('/3/run')
      await release()

      expect(res.status).toBe(409)
      expect(res.body.error).toBe('This scheduled query is already running.')
      expect(startManualRun).not.toHaveBeenCalled()
    })

    it('returns 422 when no AI provider is configured', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      isConfigured.mockResolvedValue(false)

      const res = await request(app).post('/3/run')

      expect(res.status).toBe(422)
      expect(res.body.error).toMatch(/not configured/)
      expect(startManualRun).not.toHaveBeenCalled()
    })

    it('returns 404 when the schedule does not exist or is not owned', async () => {
      getSchedule.mockResolvedValue(null)

      const res = await request(app).post('/3/run')

      expect(res.status).toBe(404)
      expect(startManualRun).not.toHaveBeenCalled()
    })

    it('returns 500 when the DB fails', async () => {
      getSchedule.mockRejectedValue(new Error('boom'))

      const res = await request(app).post('/3/run')

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Failed to run the scheduled query.')
    })
  })

  describe('GET /:id/runs', () => {
    it('returns the runs of the schedule', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      conversationStore.listScheduleRuns.mockResolvedValue([{ id: 'c1', excerpt: '3 failed' }])

      const res = await request(app).get('/3/runs')

      expect(res.status).toBe(200)
      expect(res.body.runs).toEqual([{ id: 'c1', excerpt: '3 failed' }])
      expect(conversationStore.listScheduleRuns).toHaveBeenCalledTimes(1)
      expect(conversationStore.listScheduleRuns).toHaveBeenCalledWith(3, 1)
    })

    it('returns 404 when the schedule does not exist or is not owned', async () => {
      getSchedule.mockResolvedValue(null)

      const res = await request(app).get('/3/runs')

      expect(res.status).toBe(404)
      expect(conversationStore.listScheduleRuns).not.toHaveBeenCalled()
    })

    it('returns 500 when the runs fail to load', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      conversationStore.listScheduleRuns.mockRejectedValue(new Error('boom'))

      const res = await request(app).get('/3/runs')

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Failed to list the runs of the scheduled query.')
    })
  })

  describe('DELETE /:id', () => {
    it('rejects a non-numeric id', async () => {
      const res = await request(app).delete('/nope')

      expect(res.status).toBe(400)
      expect(deleteSchedule).not.toHaveBeenCalled()
    })

    it('deletes the schedule of the user', async () => {
      deleteSchedule.mockResolvedValue(true)

      const res = await request(app).delete('/3')

      expect(res.status).toBe(200)
      expect(deleteSchedule).toHaveBeenCalledWith(3, 1)
    })

    it('returns 404 when the schedule does not exist or is not owned', async () => {
      deleteSchedule.mockResolvedValue(false)

      const res = await request(app).delete('/3')

      expect(res.status).toBe(404)
    })

    it('returns 500 when the DB fails', async () => {
      deleteSchedule.mockRejectedValue(new Error('boom'))

      const res = await request(app).delete('/3')

      expect(res.status).toBe(500)
    })
  })
})

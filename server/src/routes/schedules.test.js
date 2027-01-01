import { describe, it, expect, vi, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import { INVALID_RUN_ID, RUN_NOT_FOUND } from '../constants.js'

vi.mock('../db/schedules.js', () => ({
  listSchedules: vi.fn(),
  getSchedule: vi.fn(),
  countSchedules: vi.fn(),
  createSchedule: vi.fn(),
  updateSchedule: vi.fn(),
  setSchedulePaused: vi.fn(),
  listScheduleShares: vi.fn(),
  setScheduleShares: vi.fn(),
  deleteSchedule: vi.fn(),
}))
vi.mock('../db/users.js', () => ({ listOtherPeople: vi.fn() }))
vi.mock('../db/schedule-input-items.js', () => ({ resetInputProgress: vi.fn() }))
vi.mock('../llm/model.js', () => ({ isConfigured: vi.fn() }))
vi.mock('../schedules/manual-run.js', () => ({ startManualRun: vi.fn() }))

const {
  listSchedules,
  getSchedule,
  countSchedules,
  createSchedule,
  updateSchedule,
  setSchedulePaused,
  listScheduleShares,
  setScheduleShares,
  deleteSchedule,
} = await import('../db/schedules.js')
const { listOtherPeople } = await import('../db/users.js')
const { resetInputProgress } = await import('../db/schedule-input-items.js')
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
  sharedCount: 0,
  isOwner: true,
  ownerName: 'Me',
  nextRunAt: new Date('2030-01-01T08:00:00Z'),
}

const TEAMMATE_SCHEDULE = { ...STORED_SCHEDULE, userId: 4, sharedCount: 1, isOwner: false, ownerName: 'Ana' }
const PEOPLE = [
  { id: 4, name: 'Ana', email: 'ana@x.io' },
  { id: 7, name: 'Bruno', email: 'bruno@x.io' },
]
const OWNER_ONLY_ERROR = 'Only the owner of a scheduled query can edit, share or delete it.'
const RUN_ID = '0b4e7a52-6f1d-4c3e-9a2b-5d8f1e7c3a90'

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
    conversationStore = { listScheduleRuns: vi.fn(), getScheduleRunMessages: vi.fn() }
    app.use('/', schedulesRoute(conversationStore))
  })

  describe('GET /', () => {
    it('returns the schedules of the user and the ones shared with them, with who owns each', async () => {
      listSchedules.mockResolvedValue([
        { id: 1, question: 'Failed payments', sharedCount: 2, isOwner: true, ownerName: 'Me' },
        { id: 2, question: 'Open PRs', sharedCount: 1, isOwner: false, ownerName: 'Ana' },
      ])

      const res = await request(app).get('/')

      expect(res.status).toBe(200)
      expect(res.body.schedules).toEqual([
        { id: 1, question: 'Failed payments', sharedCount: 2, isOwner: true, ownerName: 'Me', running: false },
        { id: 2, question: 'Open PRs', sharedCount: 1, isOwner: false, ownerName: 'Ana', running: false },
      ])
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

    it('stores no input when the schedule has none, and the parsed input when it has one', async () => {
      const input = {
        source: 'zendesk',
        mode: 'each',
        views: [{ id: '360001', title: 'Legal' }],
        statuses: ['open', 'new'],
        includeOtherTickets: true,
      }

      await request(app).post('/').send(DAILY_BODY)
      await request(app)
        .post('/')
        .send({ ...DAILY_BODY, input })

      expect(createSchedule).toHaveBeenCalledTimes(2)
      expect(createSchedule.mock.calls[0][1].input).toBeNull()
      expect(createSchedule.mock.calls[1][1].input).toEqual({ ...input, statuses: ['new', 'open'] })
    })

    it('rejects an invalid input', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, input: { source: 'gmail', mode: 'each', query: ' ' } })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Write the Gmail search that finds the emails.')
      expect(createSchedule).not.toHaveBeenCalled()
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

    it('stores a schedule every 15 minutes, counted from the first slot of the hour', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...DAILY_BODY, frequency: 'every_15_minutes', minute: 50 })

      expect(res.status).toBe(201)
      expect(createSchedule).toHaveBeenCalledTimes(1)
      const [, stored] = createSchedule.mock.calls[0]
      expect(stored).toMatchObject({ frequency: 'every_15_minutes', minute: 5, hour: null })
      expect(stored.nextRunAt.getUTCMinutes() % 15).toBe(5)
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
    beforeEach(() => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
    })

    it('rejects a non-numeric id', async () => {
      const res = await request(app).put('/nope').send(DAILY_BODY)

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Invalid schedule ID.')
      expect(updateSchedule).not.toHaveBeenCalled()
    })

    it('restarts the input window only when what the input picks changes', async () => {
      const input = { source: 'gmail', mode: 'each', query: 'label:legal' }
      updateSchedule.mockImplementation(async (id, userId, schedule) => ({ id, ...schedule }))
      getSchedule.mockResolvedValue({ ...STORED_SCHEDULE, input })

      await request(app)
        .put('/3')
        .send({ ...DAILY_BODY, input: { ...input, mode: 'all' } })
      expect(resetInputProgress).not.toHaveBeenCalled()

      await request(app)
        .put('/3')
        .send({ ...DAILY_BODY, input: { ...input, query: 'label:billing' } })
      expect(resetInputProgress).toHaveBeenCalledTimes(1)
      expect(resetInputProgress).toHaveBeenCalledWith(3)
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

    it('returns 404 when the schedule does not exist or is not visible to the user', async () => {
      getSchedule.mockResolvedValue(null)

      const res = await request(app).put('/3').send(DAILY_BODY)

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Scheduled query not found.')
      expect(updateSchedule).not.toHaveBeenCalled()
    })

    it('refuses a teammate the query is only shared with', async () => {
      getSchedule.mockResolvedValue(TEAMMATE_SCHEDULE)

      const res = await request(app).put('/3').send(DAILY_BODY)

      expect(res.status).toBe(403)
      expect(res.body.error).toBe(OWNER_ONLY_ERROR)
      expect(updateSchedule).not.toHaveBeenCalled()
    })

    it('returns 404 when the schedule disappears before it is updated', async () => {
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

  describe('GET /:id/sharing', () => {
    beforeEach(() => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      listOtherPeople.mockResolvedValue(PEOPLE)
      listScheduleShares.mockResolvedValue([7])
    })

    it('returns the people the owner can pick and who the query is shared with', async () => {
      const res = await request(app).get('/3/sharing')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ people: PEOPLE, sharedWith: [7] })
      expect(listOtherPeople).toHaveBeenCalledTimes(1)
      expect(listOtherPeople).toHaveBeenCalledWith(1)
      expect(listScheduleShares).toHaveBeenCalledWith(3, 1)
    })

    it('returns 404 when the schedule does not exist or is not visible to the user', async () => {
      getSchedule.mockResolvedValue(null)

      const res = await request(app).get('/3/sharing')

      expect(res.status).toBe(404)
      expect(listOtherPeople).not.toHaveBeenCalled()
    })

    it('refuses a person the query is shared with', async () => {
      getSchedule.mockResolvedValue(TEAMMATE_SCHEDULE)

      const res = await request(app).get('/3/sharing')

      expect(res.status).toBe(403)
      expect(res.body.error).toBe(OWNER_ONLY_ERROR)
      expect(listOtherPeople).not.toHaveBeenCalled()
    })

    it('returns 404 when the schedule disappears before its shares are read', async () => {
      listScheduleShares.mockResolvedValue(null)

      const res = await request(app).get('/3/sharing')

      expect(res.status).toBe(404)
    })

    it('returns 500 when the DB fails', async () => {
      listOtherPeople.mockRejectedValue(new Error('boom'))

      const res = await request(app).get('/3/sharing')

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Failed to load who the scheduled query is shared with.')
    })
  })

  describe('PUT /:id/sharing', () => {
    beforeEach(() => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      listOtherPeople.mockResolvedValue(PEOPLE)
    })

    it('rejects a body that is not a list of user ids', async () => {
      const res = await request(app).put('/3/sharing').send({ userIds: 'everyone' })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('Send the people to share with as a list of user ids.')
      expect(setScheduleShares).not.toHaveBeenCalled()
    })

    it('shares the query of the owner with the people picked', async () => {
      setScheduleShares.mockResolvedValue({ ...STORED_SCHEDULE, sharedCount: 2 })

      const res = await request(app)
        .put('/3/sharing')
        .send({ userIds: [4, 7] })

      expect(res.status).toBe(200)
      expect(res.body.schedule).toMatchObject({ id: 3, sharedCount: 2, isOwner: true, running: false })
      expect(setScheduleShares).toHaveBeenCalledTimes(1)
      expect(setScheduleShares).toHaveBeenCalledWith(3, 1, [4, 7])
    })

    it('unshares the query from everyone', async () => {
      setScheduleShares.mockResolvedValue(STORED_SCHEDULE)

      const res = await request(app).put('/3/sharing').send({ userIds: [] })

      expect(res.status).toBe(200)
      expect(setScheduleShares).toHaveBeenCalledTimes(1)
      expect(setScheduleShares).toHaveBeenCalledWith(3, 1, [])
    })

    it('refuses to share with someone who is not in the people list', async () => {
      const res = await request(app)
        .put('/3/sharing')
        .send({ userIds: [4, 99] })

      expect(res.status).toBe(400)
      expect(res.body.error).toBe('You can only share with people who have a Soporti account.')
      expect(setScheduleShares).not.toHaveBeenCalled()
    })

    it('returns 404 when the schedule does not exist or is not visible to the user', async () => {
      getSchedule.mockResolvedValue(null)

      const res = await request(app)
        .put('/3/sharing')
        .send({ userIds: [4] })

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Scheduled query not found.')
      expect(setScheduleShares).not.toHaveBeenCalled()
    })

    it('refuses a person the query is shared with', async () => {
      getSchedule.mockResolvedValue(TEAMMATE_SCHEDULE)

      const res = await request(app)
        .put('/3/sharing')
        .send({ userIds: [7] })

      expect(res.status).toBe(403)
      expect(res.body.error).toBe(OWNER_ONLY_ERROR)
      expect(setScheduleShares).not.toHaveBeenCalled()
    })

    it('returns 404 when the schedule disappears before it is updated', async () => {
      setScheduleShares.mockResolvedValue(null)

      const res = await request(app)
        .put('/3/sharing')
        .send({ userIds: [4] })

      expect(res.status).toBe(404)
    })

    it('returns 500 when the DB fails', async () => {
      setScheduleShares.mockRejectedValue(new Error('boom'))

      const res = await request(app)
        .put('/3/sharing')
        .send({ userIds: [4] })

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

    it('lets a teammate pause a query shared with them', async () => {
      getSchedule.mockResolvedValue(TEAMMATE_SCHEDULE)
      setSchedulePaused.mockResolvedValue({ ...TEAMMATE_SCHEDULE, paused: true })

      const res = await request(app).patch('/3').send({ paused: true })

      expect(res.status).toBe(200)
      expect(setSchedulePaused).toHaveBeenCalledTimes(1)
      expect(setSchedulePaused).toHaveBeenCalledWith(3, 1, { paused: true, nextRunAt: TEAMMATE_SCHEDULE.nextRunAt })
      expect(res.body.schedule).toMatchObject({ id: 3, paused: true, isOwner: false, ownerName: 'Ana' })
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

  describe('while an admin is viewing Soporti as the user', () => {
    let impersonatedApp

    beforeEach(() => {
      impersonatedApp = express()
      impersonatedApp.use(express.json())
      impersonatedApp.use((req, _res, next) => {
        req.user = { id: 1 }
        req.impersonator = { id: 9, email: 'admin@x.io' }
        next()
      })
      impersonatedApp.use('/', schedulesRoute(conversationStore))
    })

    it.each([
      ['creates', 'post', '/', DAILY_BODY],
      ['edits', 'put', '/3', DAILY_BODY],
      ['shares', 'put', '/3/sharing', { userIds: [4] }],
      ['resumes', 'patch', '/3', { paused: false }],
    ])('refuses a request that %s a schedule, since it runs later as the user', async (_action, method, path, body) => {
      const res = await request(impersonatedApp)[method](path).send(body)

      expect(res.status).toBe(403)
      expect(res.body).toEqual({ error: 'This is not available while you are viewing Soporti as another user.' })
      expect(createSchedule).not.toHaveBeenCalled()
      expect(updateSchedule).not.toHaveBeenCalled()
      expect(setScheduleShares).not.toHaveBeenCalled()
      expect(setSchedulePaused).not.toHaveBeenCalled()
    })

    it('still runs a schedule now, inside the request', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      isConfigured.mockResolvedValue(true)

      const res = await request(impersonatedApp).post('/3/run')

      expect(res.status).toBe(202)
      expect(startManualRun).toHaveBeenCalledTimes(1)
      expect(startManualRun).toHaveBeenCalledWith(STORED_SCHEDULE, conversationStore)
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

    it('lets a teammate run a query shared with them, as its owner', async () => {
      getSchedule.mockResolvedValue(TEAMMATE_SCHEDULE)

      const res = await request(app).post('/3/run')

      expect(res.status).toBe(202)
      expect(startManualRun).toHaveBeenCalledTimes(1)
      expect(startManualRun).toHaveBeenCalledWith(TEAMMATE_SCHEDULE, conversationStore)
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

    it('refuses the run when another one starts while the provider is being checked', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      let release
      isConfigured.mockImplementation(async () => {
        release = holdRun(3)
        return true
      })

      const res = await request(app).post('/3/run')
      await release()

      expect(res.status).toBe(409)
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

    it('lists the runs of the owner to a teammate the query is shared with', async () => {
      getSchedule.mockResolvedValue(TEAMMATE_SCHEDULE)
      conversationStore.listScheduleRuns.mockResolvedValue([{ id: 'c1', excerpt: '3 failed' }])

      const res = await request(app).get('/3/runs')

      expect(res.status).toBe(200)
      expect(conversationStore.listScheduleRuns).toHaveBeenCalledTimes(1)
      expect(conversationStore.listScheduleRuns).toHaveBeenCalledWith(3, 4)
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

  describe('GET /:id/runs/:runId', () => {
    it('rejects a run id that is not a UUID', async () => {
      const res = await request(app).get('/3/runs/nope')

      expect(res.status).toBe(400)
      expect(res.body.error).toBe(INVALID_RUN_ID)
      expect(conversationStore.getScheduleRunMessages).not.toHaveBeenCalled()
    })

    it('returns the question and the answer of a run, read from the owner', async () => {
      getSchedule.mockResolvedValue(TEAMMATE_SCHEDULE)
      const messages = [
        { role: 'user', content: 'Failed payments' },
        { role: 'assistant', parts: [{ type: 'text', content: '3 failed' }] },
      ]
      conversationStore.getScheduleRunMessages.mockResolvedValue(messages)

      const res = await request(app).get(`/3/runs/${RUN_ID}`)

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ messages })
      expect(getSchedule).toHaveBeenCalledWith(3, 1)
      expect(conversationStore.getScheduleRunMessages).toHaveBeenCalledTimes(1)
      expect(conversationStore.getScheduleRunMessages).toHaveBeenCalledWith(RUN_ID, { scheduleId: 3, userId: 4 })
    })

    it('returns 404 when the schedule does not exist or is not visible to the user', async () => {
      getSchedule.mockResolvedValue(null)

      const res = await request(app).get(`/3/runs/${RUN_ID}`)

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Scheduled query not found.')
      expect(conversationStore.getScheduleRunMessages).not.toHaveBeenCalled()
    })

    it('returns 404 when the run does not belong to the schedule', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      conversationStore.getScheduleRunMessages.mockResolvedValue(null)

      const res = await request(app).get(`/3/runs/${RUN_ID}`)

      expect(res.status).toBe(404)
      expect(res.body.error).toBe(RUN_NOT_FOUND)
    })

    it('returns 500 when the run fails to load', async () => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
      conversationStore.getScheduleRunMessages.mockRejectedValue(new Error('boom'))

      const res = await request(app).get(`/3/runs/${RUN_ID}`)

      expect(res.status).toBe(500)
      expect(res.body.error).toBe('Failed to load the run.')
    })
  })

  describe('DELETE /:id', () => {
    beforeEach(() => {
      getSchedule.mockResolvedValue(STORED_SCHEDULE)
    })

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

    it('returns 404 when the schedule does not exist or is not visible to the user', async () => {
      getSchedule.mockResolvedValue(null)

      const res = await request(app).delete('/3')

      expect(res.status).toBe(404)
      expect(res.body.error).toBe('Scheduled query not found.')
      expect(deleteSchedule).not.toHaveBeenCalled()
    })

    it('refuses a teammate the query is only shared with', async () => {
      getSchedule.mockResolvedValue(TEAMMATE_SCHEDULE)

      const res = await request(app).delete('/3')

      expect(res.status).toBe(403)
      expect(res.body.error).toBe(OWNER_ONLY_ERROR)
      expect(deleteSchedule).not.toHaveBeenCalled()
    })

    it('returns 404 when the schedule disappears before it is deleted', async () => {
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

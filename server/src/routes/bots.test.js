import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import express from 'express'
import request from 'supertest'

vi.mock('../db/bots.js', () => ({
  countBots: vi.fn(),
  createBot: vi.fn(),
  deleteBot: vi.fn(),
  getBot: vi.fn(),
  listBots: vi.fn(),
  markBotRead: vi.fn(),
  updateBot: vi.fn(),
}))
vi.mock('../db/routines.js', () => ({
  deleteRoutine: vi.fn(),
  getRoutine: vi.fn(),
  getRunnableRoutine: vi.fn(),
  listRoutines: vi.fn(),
  setRoutinePaused: vi.fn(),
  updateRoutine: vi.fn(),
}))
vi.mock('../db/bot-memories.js', () => ({
  clearBotMemories: vi.fn(),
  deleteBotMemory: vi.fn(),
  listBotMemories: vi.fn(),
}))
vi.mock('../db/bot-skills.js', () => ({
  deleteBotSkill: vi.fn(),
  getBotSkill: vi.fn(),
  listBotSkills: vi.fn(),
  updateBotSkill: vi.fn(),
}))
vi.mock('../llm/model.js', () => ({ isChannelConfigured: vi.fn() }))
vi.mock('../bots/routine-runner.js', () => ({ runBotRoutine: vi.fn() }))
vi.mock('../db/schedules.js', () => ({ markScheduleRun: vi.fn(), markScheduleStarted: vi.fn() }))
vi.mock('../bots/greeting.js', () => ({ generateGreeting: vi.fn() }))

const { countBots, createBot, deleteBot, getBot, listBots, markBotRead, updateBot } = await import('../db/bots.js')
const { deleteRoutine, getRoutine, getRunnableRoutine, listRoutines, setRoutinePaused, updateRoutine } =
  await import('../db/routines.js')
const { isChannelConfigured } = await import('../llm/model.js')
const { runBotRoutine } = await import('../bots/routine-runner.js')
const { clearBotMemories, deleteBotMemory, listBotMemories } = await import('../db/bot-memories.js')
const { deleteBotSkill, getBotSkill, listBotSkills, updateBotSkill } = await import('../db/bot-skills.js')
const { generateGreeting } = await import('../bots/greeting.js')
const { trackScheduleRun } = await import('../schedules/run-tracker.js')
const { default: botsRoute } = await import('./bots.js')

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const BOT_BODY = { name: 'Ticket triager', description: 'Triage the new Zendesk tickets.', profile: 'tech' }
const BOT = { id: 4, ...BOT_BODY, avatarSeed: 'seed-1', unreadCount: 0, createdAt: '2026-11-17T10:00:00.000Z' }
const SESSION = { id: 'bot-session' }
const SKILL_SUMMARY = {
  id: 2,
  name: 'disputes-summary',
  whenToUse: 'When asked for the weekly disputes summary.',
  updatedAt: '2026-12-30T10:00:00.000Z',
}
const SKILL = { ...SKILL_SUMMARY, instructions: '1. Search the disputes.\n2. Answer with a table.' }
const SKILL_BODY = { name: 'disputes-report', whenToUse: 'Every Monday.', instructions: 'Answer with a table.' }
const ROUTINE = {
  id: 9,
  title: 'Ticket triage',
  instruction: 'Review the new tickets.',
  frequency: 'daily',
  minute: 0,
  hour: 17,
  weekday: null,
  monthDay: null,
  runDate: null,
  timezone: 'Europe/Madrid',
  paused: true,
  nextRunAt: new Date('2026-11-10T16:00:00Z'),
  lastRunAt: null,
  lastStatus: null,
}

const store = {
  resolveBot: vi.fn(),
  saveTurn: vi.fn(),
  getBotMessages: vi.fn(),
}

const app = express()
app.use(express.json({ limit: '2mb' }))
app.use((req, _res, next) => {
  req.user = { id: 7 }
  next()
})
app.use('/', botsRoute(store))

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  countBots.mockResolvedValue(0)
  createBot.mockImplementation(async (_userId, bot) => ({ ...BOT, ...bot }))
  getBot.mockResolvedValue(BOT)
  generateGreeting.mockResolvedValue('Hi! I am Ticket triager.')
  store.resolveBot.mockResolvedValue({ conversationId: 'bot-conversation', session: SESSION })
  store.saveTurn.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('bots routes', () => {
  describe('GET /', () => {
    it('lists the bots of the user', async () => {
      listBots.mockResolvedValue([BOT])

      const res = await request(app).get('/')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ bots: [BOT] })
      expect(listBots).toHaveBeenCalledWith(7)
    })

    it('returns 500 when the bots cannot be listed', async () => {
      listBots.mockRejectedValue(new Error('db down'))

      const res = await request(app).get('/')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to list the bots.' })
    })
  })

  describe('POST /', () => {
    it('creates the bot with a fresh avatar and stores its greeting before answering', async () => {
      const res = await request(app)
        .post('/')
        .send({ ...BOT_BODY, timezone: 'Europe/Madrid' })

      expect(res.status).toBe(201)
      expect(res.body.bot).toMatchObject({ id: 4, name: 'Ticket triager', profile: 'tech' })
      const [userId, input] = createBot.mock.calls[0]
      expect(userId).toBe(7)
      expect(input).toMatchObject(BOT_BODY)
      expect(input.avatarSeed).toMatch(UUID_RE)
      expect(store.resolveBot).toHaveBeenCalledWith(4, 7)
      expect(generateGreeting).toHaveBeenCalledTimes(1)
      expect(generateGreeting).toHaveBeenCalledWith(expect.objectContaining({ id: 4, name: 'Ticket triager' }), {
        userId: 7,
        timezone: 'Europe/Madrid',
      })
      expect(store.saveTurn).toHaveBeenCalledTimes(1)
      expect(store.saveTurn).toHaveBeenCalledWith('bot-conversation', {
        lastResponseId: null,
        channel: 'bots',
        session: SESSION,
        unpersistedItems: [
          { type: 'message', role: 'user', content: '(You were just created. Introduce yourself.)' },
          {
            type: 'message',
            role: 'assistant',
            status: 'completed',
            content: [{ type: 'output_text', text: 'Hi! I am Ticket triager.' }],
          },
        ],
        uiMessages: [{ role: 'assistant', parts: [{ type: 'text', content: 'Hi! I am Ticket triager.' }] }],
      })
    })

    it('keeps the avatar the user picked and trims the texts', async () => {
      await request(app)
        .post('/')
        .send({
          name: '  Triager  ',
          description: '  Triage tickets.  ',
          profile: 'support',
          avatarSeed: 'Abc-123',
          avatarStyle: { shape: 'cloud', color: 'teal', eyes: 'dot', finish: 'pearl', mood: 'happy' },
        })

      expect(createBot.mock.calls[0][1]).toEqual({
        name: 'Triager',
        description: 'Triage tickets.',
        profile: 'support',
        avatarSeed: 'Abc-123',
        avatarStyle: { shape: 'cloud', color: 'teal', eyes: 'dot', finish: 'pearl', mood: 'happy' },
      })
    })

    it('writes the greeting without a time zone when the browser sends none', async () => {
      const res = await request(app).post('/').send(BOT_BODY)

      expect(res.status).toBe(201)
      expect(generateGreeting).toHaveBeenCalledTimes(1)
      expect(generateGreeting).toHaveBeenCalledWith(expect.objectContaining({ id: 4 }), { userId: 7, timezone: null })
    })

    it('creates the bot without a pinned avatar style when none is sent', async () => {
      await request(app).post('/').send(BOT_BODY)

      expect(createBot.mock.calls[0][1].avatarStyle).toBeNull()
    })

    it.each([
      [{ name: '  ' }, 'The name is required.'],
      [{ name: 'x'.repeat(51) }, 'The name is too long (max 50 characters).'],
      [{ description: '' }, 'The description is required.'],
      [{ description: 'x'.repeat(150_001) }, 'The description is too long (max 150000 characters).'],
      [{ profile: 'sales' }, 'Profile must be one of: tech, support.'],
      [{ profile: undefined }, 'Profile must be one of: tech, support.'],
      [{ avatarSeed: 'not a seed!' }, 'The avatar seed must be 1 to 64 letters, digits or hyphens.'],
      [{ avatarSeed: 'x'.repeat(65) }, 'The avatar seed must be 1 to 64 letters, digits or hyphens.'],
      [{ avatarSeed: 42 }, 'The avatar seed must be 1 to 64 letters, digits or hyphens.'],
      [{ avatarStyle: { shape: 'sun' } }, expect.stringMatching(/^The avatar shape must be one of: circle, /)],
      [{ avatarStyle: { color: 'gold' } }, expect.stringMatching(/^The avatar color must be one of: cherry, /)],
      [{ timezone: 'Mars/Olympus' }, 'Timezone must be a valid IANA time zone name.'],
    ])('rejects %o', async (override, error) => {
      const res = await request(app)
        .post('/')
        .send({ ...BOT_BODY, ...override })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error })
      expect(createBot).not.toHaveBeenCalled()
    })

    it('refuses an eleventh bot', async () => {
      countBots.mockResolvedValue(10)

      const res = await request(app).post('/').send(BOT_BODY)

      expect(res.status).toBe(422)
      expect(res.body).toEqual({ error: 'You can only have 10 bots.' })
      expect(countBots).toHaveBeenCalledWith(7)
      expect(createBot).not.toHaveBeenCalled()
    })

    it('still creates the bot when its greeting cannot be stored', async () => {
      store.saveTurn.mockRejectedValue(new Error('db down'))

      const res = await request(app).post('/').send(BOT_BODY)

      expect(res.status).toBe(201)
      expect(res.body.bot).toMatchObject({ id: 4, name: 'Ticket triager' })
      expect(store.saveTurn).toHaveBeenCalledTimes(1)
      expect(console.error).toHaveBeenCalledWith('Failed to store the greeting of a new bot:', expect.any(Error))
    })

    it('returns 500 when the bot cannot be created', async () => {
      createBot.mockRejectedValue(new Error('db down'))

      const res = await request(app).post('/').send(BOT_BODY)

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to create the bot.' })
    })
  })

  describe('PUT /:id', () => {
    it('updates the bot and keeps its avatar when none is sent', async () => {
      updateBot.mockResolvedValue({ ...BOT, name: 'Triager' })

      const res = await request(app)
        .put('/4')
        .send({ ...BOT_BODY, name: 'Triager' })

      expect(res.status).toBe(200)
      expect(res.body.bot.name).toBe('Triager')
      expect(updateBot).toHaveBeenCalledWith(4, 7, {
        name: 'Triager',
        description: 'Triage the new Zendesk tickets.',
        profile: 'tech',
        avatarSeed: null,
        avatarStyle: null,
      })
    })

    it('ignores a time zone and never writes a greeting', async () => {
      updateBot.mockResolvedValue(BOT)

      const res = await request(app)
        .put('/4')
        .send({ ...BOT_BODY, timezone: 'Europe/Madrid' })

      expect(res.status).toBe(200)
      expect(updateBot).toHaveBeenCalledTimes(1)
      expect(generateGreeting).not.toHaveBeenCalled()
    })

    it('updates the avatar style the user picked', async () => {
      updateBot.mockResolvedValue({ ...BOT, avatarStyle: { shape: 'flower', mood: 'love' } })

      const res = await request(app)
        .put('/4')
        .send({ ...BOT_BODY, avatarStyle: { shape: 'flower', mood: 'love' } })

      expect(res.status).toBe(200)
      expect(res.body.bot.avatarStyle).toEqual({ shape: 'flower', mood: 'love' })
      expect(updateBot).toHaveBeenCalledTimes(1)
      expect(updateBot.mock.calls[0][2].avatarStyle).toEqual({ shape: 'flower', mood: 'love' })
    })

    it('returns 404 when the bot is not the user own', async () => {
      updateBot.mockResolvedValue(null)

      const res = await request(app).put('/4').send(BOT_BODY)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Bot not found.' })
    })

    it('rejects an invalid id or body', async () => {
      const badId = await request(app).put('/abc').send(BOT_BODY)
      const badBody = await request(app)
        .put('/4')
        .send({ ...BOT_BODY, name: '' })

      expect(badId.status).toBe(400)
      expect(badId.body).toEqual({ error: 'Invalid bot ID.' })
      expect(badBody.status).toBe(400)
      expect(updateBot).not.toHaveBeenCalled()
    })

    it('returns 500 when the bot cannot be updated', async () => {
      updateBot.mockRejectedValue(new Error('db down'))

      const res = await request(app).put('/4').send(BOT_BODY)

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to update the bot.' })
    })
  })

  describe('DELETE /:id', () => {
    it('deletes the bot', async () => {
      deleteBot.mockResolvedValue(true)

      const res = await request(app).delete('/4')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true })
      expect(deleteBot).toHaveBeenCalledWith(4, 7)
    })

    it('returns 404 for a bot that is not the user own and 400 for a malformed id', async () => {
      deleteBot.mockResolvedValue(false)

      expect((await request(app).delete('/4')).status).toBe(404)
      expect((await request(app).delete('/1234567890')).status).toBe(400)
    })

    it('returns 500 when the bot cannot be deleted', async () => {
      deleteBot.mockRejectedValue(new Error('db down'))

      const res = await request(app).delete('/4')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to delete the bot.' })
    })
  })

  describe('GET /:id/messages', () => {
    it('returns the messages of the bot chat', async () => {
      const messages = [{ role: 'assistant', parts: [{ type: 'text', content: 'Hi!' }] }]
      store.getBotMessages.mockResolvedValue(messages)

      const res = await request(app).get('/4/messages')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ messages })
      expect(getBot).toHaveBeenCalledWith(4, 7)
      expect(store.getBotMessages).toHaveBeenCalledWith(4, 7)
    })

    it('returns 404 for a bot that is not the user own', async () => {
      getBot.mockResolvedValue(null)

      const res = await request(app).get('/4/messages')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Bot not found.' })
      expect(store.getBotMessages).not.toHaveBeenCalled()
    })

    it('returns 500 when the bot or its messages cannot be loaded', async () => {
      getBot.mockRejectedValueOnce(new Error('db down'))
      const botFailure = await request(app).get('/4/messages')
      store.getBotMessages.mockRejectedValue(new Error('db down'))
      const messagesFailure = await request(app).get('/4/messages')

      expect(botFailure.status).toBe(500)
      expect(botFailure.body).toEqual({ error: 'Failed to load the bot.' })
      expect(messagesFailure.status).toBe(500)
      expect(messagesFailure.body).toEqual({ error: 'Failed to load the messages of the bot.' })
    })
  })

  describe('POST /:id/read', () => {
    it('marks the bot as read', async () => {
      markBotRead.mockResolvedValue(true)

      const res = await request(app).post('/4/read')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true })
      expect(markBotRead).toHaveBeenCalledWith(4, 7)
    })

    it('returns 404 for a bot that is not the user own', async () => {
      markBotRead.mockResolvedValue(false)

      expect((await request(app).post('/4/read')).status).toBe(404)
    })

    it('returns 500 when the bot cannot be marked', async () => {
      markBotRead.mockRejectedValue(new Error('db down'))

      const res = await request(app).post('/4/read')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to mark the bot as read.' })
    })
  })

  describe('memories', () => {
    it('lists the memories of the bot', async () => {
      listBotMemories.mockResolvedValue([
        { id: 12, content: 'Warned about CHK-123', createdAt: '2026-12-10T14:00:00.000Z' },
      ])

      const res = await request(app).get('/4/memories')

      expect(res.status).toBe(200)
      expect(res.body.memories).toEqual([
        { id: 12, content: 'Warned about CHK-123', createdAt: '2026-12-10T14:00:00.000Z' },
      ])
      expect(listBotMemories).toHaveBeenCalledWith({ botId: 4, userId: 7 })
    })

    it('returns 404 when listing the memories of a bot that is not found', async () => {
      getBot.mockResolvedValue(null)

      expect((await request(app).get('/4/memories')).status).toBe(404)
      expect(listBotMemories).not.toHaveBeenCalled()
    })

    it('returns 500 when the memories cannot be listed', async () => {
      listBotMemories.mockRejectedValue(new Error('db down'))

      const res = await request(app).get('/4/memories')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to load the memory of the bot.' })
    })

    it('forgets one memory scoped to the owner', async () => {
      deleteBotMemory.mockResolvedValue(true)

      const res = await request(app).delete('/4/memories/12')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true })
      expect(deleteBotMemory).toHaveBeenCalledWith(12, { botId: 4, userId: 7 })
    })

    it('returns 404 for a memory that is not one of the bot', async () => {
      deleteBotMemory.mockResolvedValue(false)

      const res = await request(app).delete('/4/memories/12')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Memory not found.' })
    })

    it('rejects a malformed memory id', async () => {
      const res = await request(app).delete('/4/memories/x')

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid memory ID.' })
      expect(deleteBotMemory).not.toHaveBeenCalled()
    })

    it('returns 500 when a memory cannot be forgotten', async () => {
      deleteBotMemory.mockRejectedValue(new Error('db down'))

      const res = await request(app).delete('/4/memories/12')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to forget the memory.' })
    })

    it('forgets everything the bot remembers', async () => {
      const res = await request(app).delete('/4/memories')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true })
      expect(clearBotMemories).toHaveBeenCalledWith({ botId: 4, userId: 7 })
    })

    it('returns 404 when clearing the memory of a bot that is not found', async () => {
      getBot.mockResolvedValue(null)

      expect((await request(app).delete('/4/memories')).status).toBe(404)
      expect(clearBotMemories).not.toHaveBeenCalled()
    })

    it('returns 500 when the memory cannot be cleared', async () => {
      clearBotMemories.mockRejectedValue(new Error('db down'))

      const res = await request(app).delete('/4/memories')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to clear the memory.' })
    })
  })

  describe('skills', () => {
    it('lists the skills of the bot without their instructions', async () => {
      listBotSkills.mockResolvedValue([SKILL_SUMMARY])

      const res = await request(app).get('/4/skills')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ skills: [SKILL_SUMMARY] })
      expect(listBotSkills).toHaveBeenCalledTimes(1)
      expect(listBotSkills).toHaveBeenCalledWith({ botId: 4, userId: 7 })
    })

    it('returns 404 when listing the skills of a bot of another user', async () => {
      getBot.mockResolvedValue(null)

      const res = await request(app).get('/4/skills')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Bot not found.' })
      expect(getBot).toHaveBeenCalledTimes(1)
      expect(getBot).toHaveBeenCalledWith(4, 7)
      expect(listBotSkills).not.toHaveBeenCalled()
    })

    it('returns 500 when the skills cannot be listed', async () => {
      listBotSkills.mockRejectedValue(new Error('db down'))

      const res = await request(app).get('/4/skills')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to load the skills of the bot.' })
    })

    it('reads one skill with its instructions, scoped to the owner', async () => {
      getBotSkill.mockResolvedValue(SKILL)

      const res = await request(app).get('/4/skills/disputes-summary')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ skill: SKILL })
      expect(getBotSkill).toHaveBeenCalledTimes(1)
      expect(getBotSkill).toHaveBeenCalledWith('disputes-summary', { botId: 4, userId: 7 })
    })

    it('returns 404 for a skill that is not one of a bot of the user', async () => {
      getBotSkill.mockResolvedValue(null)

      const res = await request(app).get('/4/skills/disputes-summary')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Skill not found.' })
    })

    it('returns 500 when a skill cannot be read', async () => {
      getBotSkill.mockRejectedValue(new Error('db down'))

      const res = await request(app).get('/4/skills/disputes-summary')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to load the skill.' })
    })

    it.each([
      ['get', 'Disputes'],
      ['put', 'a'.repeat(51)],
      ['delete', 'disputes_summary'],
    ])('rejects a skill name the bot could never have saved (%s)', async (method, name) => {
      const res = await request(app)[method](`/4/skills/${name}`).send(SKILL_BODY)

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid skill name.' })
      expect(getBotSkill).not.toHaveBeenCalled()
      expect(updateBotSkill).not.toHaveBeenCalled()
      expect(deleteBotSkill).not.toHaveBeenCalled()
    })

    it('edits a skill of the bot with its text tidied up and returns it with its instructions', async () => {
      const skill = { ...SKILL, ...SKILL_BODY }
      updateBotSkill.mockResolvedValue({ skill })

      const res = await request(app)
        .put('/4/skills/disputes-summary')
        .send({ ...SKILL_BODY, whenToUse: '  Every\n Monday. ' })

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ skill })
      expect(updateBotSkill).toHaveBeenCalledTimes(1)
      expect(updateBotSkill).toHaveBeenCalledWith('disputes-summary', { botId: 4, userId: 7 }, SKILL_BODY)
    })

    it.each([
      [{ ...SKILL_BODY, name: 'Disputes report' }, /is not a valid skill name/],
      [{ ...SKILL_BODY, whenToUse: 'a'.repeat(301) }, /^When to use is too long \(max 300 characters\)\.$/],
      [{ ...SKILL_BODY, instructions: '  ' }, /^The text of the instructions is required\.$/],
    ])('refuses an invalid skill with the same rules the bot follows', async (body, error) => {
      const res = await request(app).put('/4/skills/disputes-summary').send(body)

      expect(res.status).toBe(400)
      expect(res.body.error).toMatch(error)
      expect(updateBotSkill).not.toHaveBeenCalled()
    })

    it('returns 404 when the skill is not one of a bot of the user', async () => {
      updateBotSkill.mockResolvedValue(null)

      const res = await request(app).put('/4/skills/disputes-summary').send(SKILL_BODY)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Skill not found.' })
    })

    it('returns 409 when another skill of the bot already has the new name', async () => {
      updateBotSkill.mockResolvedValue({ exists: true })

      const res = await request(app).put('/4/skills/disputes-summary').send(SKILL_BODY)

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'This bot already has a skill named "disputes-report".' })
    })

    it('returns 500 when a skill cannot be saved', async () => {
      updateBotSkill.mockRejectedValue(new Error('db down'))

      const res = await request(app).put('/4/skills/disputes-summary').send(SKILL_BODY)

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to save the skill.' })
    })

    it('deletes a skill of the bot scoped to the owner', async () => {
      deleteBotSkill.mockResolvedValue(true)

      const res = await request(app).delete('/4/skills/disputes-summary')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true })
      expect(deleteBotSkill).toHaveBeenCalledTimes(1)
      expect(deleteBotSkill).toHaveBeenCalledWith('disputes-summary', { botId: 4, userId: 7 })
    })

    it('returns 404 when deleting a skill that is not one of a bot of the user', async () => {
      deleteBotSkill.mockResolvedValue(false)

      const res = await request(app).delete('/4/skills/disputes-summary')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Skill not found.' })
    })

    it('returns 500 when a skill cannot be deleted', async () => {
      deleteBotSkill.mockRejectedValue(new Error('db down'))

      const res = await request(app).delete('/4/skills/disputes-summary')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to delete the skill.' })
    })
  })

  describe('GET /:id/routines', () => {
    it('lists the routines of the bot', async () => {
      listRoutines.mockResolvedValue([ROUTINE])

      const res = await request(app).get('/4/routines')

      expect(res.status).toBe(200)
      expect(res.body.routines).toHaveLength(1)
      expect(res.body.routines[0]).toMatchObject({ id: 9, title: 'Ticket triage', paused: true, running: false })
      expect(listRoutines).toHaveBeenCalledWith({ botId: 4, userId: 7 })
    })

    it('returns 404 for a bot that is not the user own', async () => {
      getBot.mockResolvedValue(null)

      expect((await request(app).get('/4/routines')).status).toBe(404)
      expect(listRoutines).not.toHaveBeenCalled()
    })

    it('returns 500 when the routines cannot be listed', async () => {
      listRoutines.mockRejectedValue(new Error('db down'))

      const res = await request(app).get('/4/routines')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to list the routines.' })
    })
  })

  describe('POST /:id/routines/:routineId/run', () => {
    const RUNNABLE = { ...ROUTINE, question: 'Review the new tickets.', userId: 7, botId: 4 }

    beforeEach(() => {
      getRunnableRoutine.mockResolvedValue(RUNNABLE)
      isChannelConfigured.mockResolvedValue(true)
    })

    it('starts the run and answers 202', async () => {
      const res = await request(app).post('/4/routines/9/run')

      expect(res.status).toBe(202)
      expect(res.body).toEqual({ running: true })
      expect(getRunnableRoutine).toHaveBeenCalledWith(9, { botId: 4, userId: 7 })
      expect(runBotRoutine).toHaveBeenCalledTimes(1)
      expect(runBotRoutine).toHaveBeenCalledWith(RUNNABLE, store, {
        launchedBy: null,
        launchRoutine: expect.any(Function),
      })
    })

    it('answers 404 for a routine that is missing or not the user own', async () => {
      getRunnableRoutine.mockResolvedValue(null)

      const res = await request(app).post('/4/routines/9/run')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Routine not found.' })
      expect(runBotRoutine).not.toHaveBeenCalled()
    })

    it('answers 409 while the routine is already running', async () => {
      let release
      const running = trackScheduleRun(9, () => new Promise(resolve => (release = resolve)))

      const res = await request(app).post('/4/routines/9/run')
      release()
      await running

      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'This routine is already running.' })
      expect(runBotRoutine).not.toHaveBeenCalled()
    })

    it('answers 422 when the model of the bots is not configured', async () => {
      isChannelConfigured.mockResolvedValue(false)

      const res = await request(app).post('/4/routines/9/run')

      expect(res.status).toBe(422)
      expect(isChannelConfigured).toHaveBeenCalledWith('bots')
      expect(runBotRoutine).not.toHaveBeenCalled()
    })

    it('answers 400 for a malformed routine id', async () => {
      const res = await request(app).post('/4/routines/abc/run')

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid routine ID.' })
    })

    it('answers 500 when the routine cannot be read', async () => {
      getRunnableRoutine.mockRejectedValue(new Error('db down'))

      const res = await request(app).post('/4/routines/9/run')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to run the routine.' })
    })
  })

  describe('PUT /:id/routines/:routineId', () => {
    const EDIT_BODY = {
      title: 'Morning sweep',
      instruction: 'Check the new tickets.',
      frequency: 'weekly',
      hour: 8,
      minute: 30,
      weekday: 1,
      monthDay: null,
      date: null,
      timezone: 'Europe/Madrid',
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-17T10:00:00Z'))
      getRoutine.mockResolvedValue(ROUTINE)
      updateRoutine.mockImplementation(async (id, _scope, routine) => ({ id, ...routine }))
    })

    it('saves the edited routine and recomputes its next run', async () => {
      const res = await request(app).put('/4/routines/9').send(EDIT_BODY)

      expect(res.status).toBe(200)
      expect(res.body.routine).toMatchObject({ id: 9, title: 'Morning sweep', frequency: 'weekly' })
      expect(updateRoutine).toHaveBeenCalledTimes(1)
      expect(updateRoutine).toHaveBeenCalledWith(
        9,
        { botId: 4, userId: 7 },
        {
          title: 'Morning sweep',
          instruction: 'Check the new tickets.',
          frequency: 'weekly',
          minute: 30,
          hour: 8,
          weekday: 1,
          monthDay: null,
          runDate: null,
          timezone: 'Europe/Madrid',
          paused: true,
          nextRunAt: new Date('2026-11-23T07:30:00Z'),
        }
      )
    })

    it('keeps the stored input when the edit does not mention it', async () => {
      const input = { source: 'gmail', mode: 'each', query: 'label:legal' }
      getRoutine.mockResolvedValue({ ...ROUTINE, input })

      await request(app).put('/4/routines/9').send(EDIT_BODY)

      expect(updateRoutine.mock.calls[0][2].input).toEqual(input)
    })

    it('replaces the input with the one it was given, and clears it with null', async () => {
      getRoutine.mockResolvedValue({ ...ROUTINE, input: { source: 'gmail', mode: 'each', query: 'label:legal' } })

      await request(app)
        .put('/4/routines/9')
        .send({ ...EDIT_BODY, input: { source: 'gmail', mode: 'all', query: 'from:carrier' } })
      await request(app)
        .put('/4/routines/9')
        .send({ ...EDIT_BODY, input: null })

      expect(updateRoutine.mock.calls[0][2].input).toEqual({ source: 'gmail', query: 'from:carrier', mode: 'all' })
      expect(updateRoutine.mock.calls[1][2].input).toBeNull()
    })

    it('rejects an invalid input before touching the database', async () => {
      const res = await request(app)
        .put('/4/routines/9')
        .send({ ...EDIT_BODY, input: { source: 'zendesk', mode: 'each', views: [] } })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Pick at least one Zendesk view.' })
      expect(getRoutine).not.toHaveBeenCalled()
    })

    it('stores the time zone it was given', async () => {
      await request(app)
        .put('/4/routines/9')
        .send({ ...EDIT_BODY, timezone: 'America/New_York' })

      expect(updateRoutine.mock.calls[0][2]).toMatchObject({
        timezone: 'America/New_York',
        nextRunAt: new Date('2026-11-23T13:30:00Z'),
      })
    })

    it('rejects a missing or invalid time zone before touching the database', async () => {
      const missing = await request(app)
        .put('/4/routines/9')
        .send({ ...EDIT_BODY, timezone: undefined })
      const invalid = await request(app)
        .put('/4/routines/9')
        .send({ ...EDIT_BODY, timezone: 'Mars/Base' })

      expect(missing.status).toBe(400)
      expect(invalid.status).toBe(400)
      expect(invalid.body).toEqual({ error: 'Timezone must be a valid IANA time zone name.' })
      expect(getRoutine).not.toHaveBeenCalled()
      expect(updateRoutine).not.toHaveBeenCalled()
    })

    it('rejects an empty title', async () => {
      const res = await request(app)
        .put('/4/routines/9')
        .send({ ...EDIT_BODY, title: '  ' })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'The title is required.' })
      expect(updateRoutine).not.toHaveBeenCalled()
    })

    it('rejects a one-off routine without a date', async () => {
      const res = await request(app)
        .put('/4/routines/9')
        .send({ ...EDIT_BODY, frequency: 'once' })

      expect(res.status).toBe(400)
      expect(updateRoutine).not.toHaveBeenCalled()
    })

    it('rejects a malformed routine id', async () => {
      const res = await request(app).put('/4/routines/abc').send(EDIT_BODY)

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid routine ID.' })
    })

    it('answers 404 when the routine is missing or not the user', async () => {
      getRoutine.mockResolvedValue(null)

      const res = await request(app).put('/4/routines/9').send(EDIT_BODY)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Routine not found.' })
      expect(updateRoutine).not.toHaveBeenCalled()
    })

    it('answers 404 when the routine vanished before the write', async () => {
      updateRoutine.mockResolvedValue(null)

      const res = await request(app).put('/4/routines/9').send(EDIT_BODY)

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Routine not found.' })
    })

    it('answers 500 when the read fails', async () => {
      getRoutine.mockRejectedValue(new Error('db down'))

      const res = await request(app).put('/4/routines/9').send(EDIT_BODY)

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to save the routine.' })
    })
  })

  describe('PATCH /:id/routines/:routineId', () => {
    beforeEach(() => {
      getRoutine.mockResolvedValue(ROUTINE)
      setRoutinePaused.mockImplementation(async (id, _scope, changes) => ({ ...ROUTINE, id, ...changes }))
    })

    it('pauses a routine and leaves its next run alone', async () => {
      const res = await request(app).patch('/4/routines/9').send({ paused: true })

      expect(res.status).toBe(200)
      expect(res.body.routine).toMatchObject({ id: 9, paused: true })
      expect(getRoutine).toHaveBeenCalledWith(9, { botId: 4, userId: 7 })
      expect(setRoutinePaused).toHaveBeenCalledWith(
        9,
        { botId: 4, userId: 7 },
        {
          paused: true,
          nextRunAt: ROUTINE.nextRunAt,
        }
      )
    })

    it('resumes a routine from now on', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-11-17T10:00:00Z'))

      const res = await request(app).patch('/4/routines/9').send({ paused: false })

      expect(res.status).toBe(200)
      expect(setRoutinePaused.mock.calls[0][2]).toEqual({
        paused: false,
        nextRunAt: new Date('2026-11-17T16:00:00Z'),
      })
    })

    it('resumes a one-off routine at its own instant', async () => {
      getRoutine.mockResolvedValue({ ...ROUTINE, frequency: 'once', hour: 9, runDate: '2026-11-20' })

      await request(app).patch('/4/routines/9').send({ paused: false })

      expect(setRoutinePaused.mock.calls[0][2].nextRunAt).toEqual(new Date('2026-11-20T08:00:00Z'))
    })

    it('rejects a paused flag that is not a boolean and a malformed routine id', async () => {
      const badFlag = await request(app).patch('/4/routines/9').send({ paused: 'yes' })
      const badId = await request(app).patch('/4/routines/x').send({ paused: true })

      expect(badFlag.status).toBe(400)
      expect(badFlag.body).toEqual({ error: 'Paused must be true or false.' })
      expect(badId.status).toBe(400)
      expect(badId.body).toEqual({ error: 'Invalid routine ID.' })
      expect(setRoutinePaused).not.toHaveBeenCalled()
    })

    it('returns 404 for a routine that is not one of the bot, or that disappeared meanwhile', async () => {
      getRoutine.mockResolvedValueOnce(null)
      const missing = await request(app).patch('/4/routines/9').send({ paused: true })
      setRoutinePaused.mockResolvedValueOnce(null)
      const vanished = await request(app).patch('/4/routines/9').send({ paused: true })

      expect(missing.status).toBe(404)
      expect(missing.body).toEqual({ error: 'Routine not found.' })
      expect(vanished.status).toBe(404)
    })

    it('returns 500 when the routine cannot be updated', async () => {
      getRoutine.mockRejectedValue(new Error('db down'))

      const res = await request(app).patch('/4/routines/9').send({ paused: true })

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to update the routine.' })
    })
  })

  describe('routines while an admin is viewing Soporti as the user', () => {
    const impersonatedApp = express()
    impersonatedApp.use(express.json())
    impersonatedApp.use((req, _res, next) => {
      req.user = { id: 7 }
      req.impersonator = { id: 9, email: 'admin@x.io' }
      next()
    })
    impersonatedApp.use('/', botsRoute(store))

    it.each([
      [
        'edits',
        'put',
        { title: 'Morning sweep', instruction: 'Read my inbox.', frequency: 'daily', hour: 8, minute: 0 },
      ],
      ['resumes', 'patch', { paused: false }],
    ])('refuses a request that %s a routine, since it runs later as the user', async (_action, method, body) => {
      const res = await request(impersonatedApp)[method]('/4/routines/9').send(body)

      expect(res.status).toBe(403)
      expect(res.body).toEqual({ error: 'This is not available while you are viewing Soporti as another user.' })
      expect(getRoutine).not.toHaveBeenCalled()
      expect(updateRoutine).not.toHaveBeenCalled()
      expect(setRoutinePaused).not.toHaveBeenCalled()
    })
  })

  describe('skills while an admin is viewing Soporti as the user', () => {
    const impersonatedApp = express()
    impersonatedApp.use(express.json())
    impersonatedApp.use((req, _res, next) => {
      req.user = { id: 7 }
      req.impersonator = { id: 9, email: 'admin@x.io' }
      next()
    })
    impersonatedApp.use('/', botsRoute(store))

    it.each([
      ['edits', 'put'],
      ['deletes', 'delete'],
    ])('refuses a request that %s a skill, like the bot refuses to', async (_action, method) => {
      const res = await request(impersonatedApp)[method]('/4/skills/disputes-summary').send(SKILL_BODY)

      expect(res.status).toBe(403)
      expect(res.body).toEqual({ error: 'This is not available while you are viewing Soporti as another user.' })
      expect(updateBotSkill).not.toHaveBeenCalled()
      expect(deleteBotSkill).not.toHaveBeenCalled()
    })

    it('still lists and reads the skills', async () => {
      listBotSkills.mockResolvedValue([SKILL_SUMMARY])
      getBotSkill.mockResolvedValue(SKILL)

      expect((await request(impersonatedApp).get('/4/skills')).body).toEqual({ skills: [SKILL_SUMMARY] })
      expect((await request(impersonatedApp).get('/4/skills/disputes-summary')).body).toEqual({ skill: SKILL })
    })
  })

  describe('DELETE /:id/routines/:routineId', () => {
    it('deletes a routine of the bot', async () => {
      deleteRoutine.mockResolvedValue(true)

      const res = await request(app).delete('/4/routines/9')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: true })
      expect(deleteRoutine).toHaveBeenCalledWith(9, { botId: 4, userId: 7 })
    })

    it('returns 404 for a routine that is not one of the bot', async () => {
      deleteRoutine.mockResolvedValue(false)

      const res = await request(app).delete('/4/routines/9')

      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Routine not found.' })
    })

    it('returns 500 when the routine cannot be deleted', async () => {
      deleteRoutine.mockRejectedValue(new Error('db down'))

      const res = await request(app).delete('/4/routines/9')

      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Failed to delete the routine.' })
    })
  })
})

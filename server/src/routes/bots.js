import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { BOT_GREETING_TURN, VALID_PROFILES } from '../agent/system-prompt.js'
import {
  BOT_DESCRIPTION_MAX_LENGTH,
  BOT_NAME_MAX_LENGTH,
  LLM_NOT_CONFIGURED_ERROR,
  MAX_BOTS_PER_USER,
  ROUTINE_LAUNCH_NOT_CONFIGURED,
  ROUTINE_LAUNCH_NOT_FOUND,
  ROUTINE_LAUNCH_RUNNING,
  SKILL_NAME_RE,
} from '../constants.js'
import { countBots, createBot, deleteBot, getBot, listBots, markBotRead, updateBot } from '../db/bots.js'
import { clearBotMemories, deleteBotMemory, listBotMemories } from '../db/bot-memories.js'
import { deleteBotSkill, getBotSkill, listBotSkills, updateBotSkill } from '../db/bot-skills.js'
import { deleteRoutine, getRoutine, listRoutines, setRoutinePaused } from '../db/routines.js'
import { parseAvatarStyle } from '../bots/avatar-style.js'
import { appendToBotChat, buildBotTurnItems } from '../bots/bot-chat.js'
import { generateGreeting } from '../bots/greeting.js'
import { parseRequiredText } from '../bots/input.js'
import { parseBotSkill } from '../bots/skill-input.js'
import { changeRoutine } from '../bots/routines.js'
import { refuseWhileImpersonating } from '../middleware/auth.js'
import { parseInputSettings } from '../schedules/input-settings.js'
import { launchRoutine } from '../schedules/manual-run.js'
import { parsePaused, resumedRunAt } from '../schedules/pause.js'
import { isValidTimezone, parseTimezone } from '../schedules/next-run.js'
import { withRunning } from '../schedules/run-tracker.js'

const ID_RE = /^\d{1,9}$/
const AVATAR_SEED_RE = /^[A-Za-z0-9-]{1,64}$/
const BOT_NOT_FOUND = 'Bot not found.'
const ROUTINE_NOT_FOUND = 'Routine not found.'
const MEMORY_NOT_FOUND = 'Memory not found.'
const SKILL_NOT_FOUND = 'Skill not found.'
const LAUNCH_REFUSALS = {
  [ROUTINE_LAUNCH_NOT_FOUND]: { status: 404, error: ROUTINE_NOT_FOUND },
  [ROUTINE_LAUNCH_RUNNING]: { status: 409, error: 'This routine is already running.' },
  [ROUTINE_LAUNCH_NOT_CONFIGURED]: { status: 422, error: LLM_NOT_CONFIGURED_ERROR },
}

function parseAvatarSeed(avatarSeed) {
  if (avatarSeed === undefined || avatarSeed === null) return { value: null }
  if (typeof avatarSeed !== 'string' || !AVATAR_SEED_RE.test(avatarSeed)) {
    return { error: 'The avatar seed must be 1 to 64 letters, digits or hyphens.' }
  }

  return { value: avatarSeed }
}

function parseBotInput(body) {
  const { name, description, profile, avatarSeed, avatarStyle } = body ?? {}

  const parsedName = parseRequiredText(name, { label: 'The name', maxLength: BOT_NAME_MAX_LENGTH })
  if (parsedName.error) return parsedName

  const parsedDescription = parseRequiredText(description, {
    label: 'The description',
    maxLength: BOT_DESCRIPTION_MAX_LENGTH,
  })
  if (parsedDescription.error) return parsedDescription

  if (!VALID_PROFILES.includes(profile)) {
    return { error: `Profile must be one of: ${VALID_PROFILES.join(', ')}.` }
  }

  const parsedSeed = parseAvatarSeed(avatarSeed)
  if (parsedSeed.error) return parsedSeed

  const parsedStyle = parseAvatarStyle(avatarStyle)
  if (parsedStyle.error) return parsedStyle

  return {
    value: {
      name: parsedName.value,
      description: parsedDescription.value,
      profile,
      avatarSeed: parsedSeed.value,
      avatarStyle: parsedStyle.value,
    },
  }
}

function parseIdParam(error, key) {
  return (req, res, next, raw) => {
    if (!ID_RE.test(raw)) return res.status(400).json({ error })

    req[key] = Number(raw)
    next()
  }
}

function parseSkillName(req, res, next, raw) {
  if (!SKILL_NAME_RE.test(raw)) return res.status(400).json({ error: 'Invalid skill name.' })

  next()
}

async function loadBot(req, res, next) {
  try {
    req.bot = await getBot(req.botId, req.user.id)
    if (!req.bot) return res.status(404).json({ error: BOT_NOT_FOUND })

    next()
  } catch (err) {
    console.error('Failed to load a bot:', err)
    res.status(500).json({ error: 'Failed to load the bot.' })
  }
}

async function storeGreeting(conversationStore, bot, { userId, timezone }) {
  try {
    const conversation = await conversationStore.resolveBot(bot.id, userId)
    const greeting = await generateGreeting(bot, { userId, timezone })

    await appendToBotChat(conversationStore, conversation, {
      parts: [{ type: 'text', content: greeting }],
      items: buildBotTurnItems(BOT_GREETING_TURN, greeting),
    })
  } catch (err) {
    console.error('Failed to store the greeting of a new bot:', err)
  }
}

function botScope(req) {
  return { botId: req.botId, userId: req.user.id }
}

export default function botsRoute(conversationStore) {
  const router = Router()

  router.param('id', parseIdParam('Invalid bot ID.', 'botId'))
  router.param('routineId', parseIdParam('Invalid routine ID.', 'routineId'))
  router.param('memoryId', parseIdParam('Invalid memory ID.', 'memoryId'))
  router.param('skillName', parseSkillName)

  router.get('/', async (req, res) => {
    try {
      res.json({ bots: await listBots(req.user.id) })
    } catch (err) {
      console.error('Failed to list bots:', err)
      res.status(500).json({ error: 'Failed to list the bots.' })
    }
  })

  router.post('/', async (req, res) => {
    const { error, value } = parseBotInput(req.body)
    if (error) return res.status(400).json({ error })

    const parsedTimezone = parseTimezone(req.body?.timezone)
    if (parsedTimezone.error) return res.status(400).json({ error: parsedTimezone.error })

    try {
      if ((await countBots(req.user.id)) >= MAX_BOTS_PER_USER) {
        return res.status(422).json({ error: `You can only have ${MAX_BOTS_PER_USER} bots.` })
      }

      const bot = await createBot(req.user.id, { ...value, avatarSeed: value.avatarSeed ?? randomUUID() })
      await storeGreeting(conversationStore, bot, { userId: req.user.id, timezone: parsedTimezone.value })

      res.status(201).json({ bot })
    } catch (err) {
      console.error('Failed to create a bot:', err)
      res.status(500).json({ error: 'Failed to create the bot.' })
    }
  })

  router.put('/:id', async (req, res) => {
    const { error, value } = parseBotInput(req.body)
    if (error) return res.status(400).json({ error })

    try {
      const bot = await updateBot(req.botId, req.user.id, value)
      if (!bot) return res.status(404).json({ error: BOT_NOT_FOUND })

      res.json({ bot })
    } catch (err) {
      console.error('Failed to update a bot:', err)
      res.status(500).json({ error: 'Failed to update the bot.' })
    }
  })

  router.delete('/:id', async (req, res) => {
    try {
      const removed = await deleteBot(req.botId, req.user.id)
      if (!removed) return res.status(404).json({ error: BOT_NOT_FOUND })

      res.json({ ok: true })
    } catch (err) {
      console.error('Failed to delete a bot:', err)
      res.status(500).json({ error: 'Failed to delete the bot.' })
    }
  })

  router.get('/:id/messages', loadBot, async (req, res) => {
    try {
      res.json({ messages: await conversationStore.getBotMessages(req.bot.id, req.user.id) })
    } catch (err) {
      console.error('Failed to load the messages of a bot:', err)
      res.status(500).json({ error: 'Failed to load the messages of the bot.' })
    }
  })

  router.post('/:id/read', async (req, res) => {
    try {
      const marked = await markBotRead(req.botId, req.user.id)
      if (!marked) return res.status(404).json({ error: BOT_NOT_FOUND })

      res.json({ ok: true })
    } catch (err) {
      console.error('Failed to mark a bot as read:', err)
      res.status(500).json({ error: 'Failed to mark the bot as read.' })
    }
  })

  router.get('/:id/routines', loadBot, async (req, res) => {
    try {
      const routines = await listRoutines(botScope(req))
      res.json({ routines: routines.map(withRunning) })
    } catch (err) {
      console.error('Failed to list the routines of a bot:', err)
      res.status(500).json({ error: 'Failed to list the routines.' })
    }
  })

  router.put('/:id/routines/:routineId', refuseWhileImpersonating, async (req, res) => {
    if (!isValidTimezone(req.body?.timezone)) {
      return res.status(400).json({ error: 'Timezone must be a valid IANA time zone name.' })
    }

    const input = Object.hasOwn(req.body, 'input') ? parseInputSettings(req.body.input) : { value: undefined }
    if (input.error) return res.status(400).json({ error: input.error })

    try {
      const { error, value: routine } = await changeRoutine(req.routineId, botScope(req), {
        changes: req.body,
        timezone: req.body.timezone,
        input: input.value,
      })
      if (error) return res.status(400).json({ error })
      if (!routine) return res.status(404).json({ error: ROUTINE_NOT_FOUND })

      res.json({ routine })
    } catch (err) {
      console.error('Failed to edit a routine:', err)
      res.status(500).json({ error: 'Failed to save the routine.' })
    }
  })

  router.patch('/:id/routines/:routineId', refuseWhileImpersonating, async (req, res) => {
    const { error, value: paused } = parsePaused(req.body)
    if (error) return res.status(400).json({ error })

    try {
      const routine = await getRoutine(req.routineId, botScope(req))
      if (!routine) return res.status(404).json({ error: ROUTINE_NOT_FOUND })

      const updated = await setRoutinePaused(req.routineId, botScope(req), {
        paused,
        nextRunAt: resumedRunAt(routine, paused),
      })
      if (!updated) return res.status(404).json({ error: ROUTINE_NOT_FOUND })

      res.json({ routine: updated })
    } catch (err) {
      console.error('Failed to pause or resume a routine:', err)
      res.status(500).json({ error: 'Failed to update the routine.' })
    }
  })

  router.post('/:id/routines/:routineId/run', async (req, res) => {
    try {
      const { refusal } = await launchRoutine(req.routineId, botScope(req), { conversationStore })
      if (refusal) return res.status(LAUNCH_REFUSALS[refusal].status).json({ error: LAUNCH_REFUSALS[refusal].error })

      res.status(202).json({ running: true })
    } catch (err) {
      console.error('Failed to start a routine run:', err)
      res.status(500).json({ error: 'Failed to run the routine.' })
    }
  })

  router.delete('/:id/routines/:routineId', async (req, res) => {
    try {
      const removed = await deleteRoutine(req.routineId, botScope(req))
      if (!removed) return res.status(404).json({ error: ROUTINE_NOT_FOUND })

      res.json({ ok: true })
    } catch (err) {
      console.error('Failed to delete a routine:', err)
      res.status(500).json({ error: 'Failed to delete the routine.' })
    }
  })

  router.get('/:id/memories', loadBot, async (req, res) => {
    try {
      res.json({ memories: await listBotMemories(botScope(req)) })
    } catch (err) {
      console.error('Failed to list the memories of a bot:', err)
      res.status(500).json({ error: 'Failed to load the memory of the bot.' })
    }
  })

  router.delete('/:id/memories/:memoryId', async (req, res) => {
    try {
      const removed = await deleteBotMemory(req.memoryId, botScope(req))
      if (!removed) return res.status(404).json({ error: MEMORY_NOT_FOUND })

      res.json({ ok: true })
    } catch (err) {
      console.error('Failed to forget a memory of a bot:', err)
      res.status(500).json({ error: 'Failed to forget the memory.' })
    }
  })

  router.delete('/:id/memories', loadBot, async (req, res) => {
    try {
      await clearBotMemories(botScope(req))

      res.json({ ok: true })
    } catch (err) {
      console.error('Failed to clear the memory of a bot:', err)
      res.status(500).json({ error: 'Failed to clear the memory.' })
    }
  })

  router.get('/:id/skills', loadBot, async (req, res) => {
    try {
      res.json({ skills: await listBotSkills(botScope(req)) })
    } catch (err) {
      console.error('Failed to list the skills of a bot:', err)
      res.status(500).json({ error: 'Failed to load the skills of the bot.' })
    }
  })

  router.get('/:id/skills/:skillName', async (req, res) => {
    try {
      const skill = await getBotSkill(req.params.skillName, botScope(req))
      if (!skill) return res.status(404).json({ error: SKILL_NOT_FOUND })

      res.json({ skill })
    } catch (err) {
      console.error('Failed to load a skill of a bot:', err)
      res.status(500).json({ error: 'Failed to load the skill.' })
    }
  })

  router.put('/:id/skills/:skillName', refuseWhileImpersonating, async (req, res) => {
    const { error, value } = parseBotSkill(req.body)
    if (error) return res.status(400).json({ error })

    try {
      const updated = await updateBotSkill(req.params.skillName, botScope(req), value)
      if (!updated) return res.status(404).json({ error: SKILL_NOT_FOUND })
      if (updated.exists) return res.status(409).json({ error: `This bot already has a skill named "${value.name}".` })

      res.json({ skill: updated.skill })
    } catch (err) {
      console.error('Failed to edit a skill of a bot:', err)
      res.status(500).json({ error: 'Failed to save the skill.' })
    }
  })

  router.delete('/:id/skills/:skillName', refuseWhileImpersonating, async (req, res) => {
    try {
      const removed = await deleteBotSkill(req.params.skillName, botScope(req))
      if (!removed) return res.status(404).json({ error: SKILL_NOT_FOUND })

      res.json({ ok: true })
    } catch (err) {
      console.error('Failed to delete a skill of a bot:', err)
      res.status(500).json({ error: 'Failed to delete the skill.' })
    }
  })

  return router
}

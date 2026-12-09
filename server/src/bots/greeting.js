import { Agent, run } from '@openai/agents'
import { resolveModelForAgent } from '../llm/model.js'
import { BOT_GREETING_TURN, buildBotGreetingPrompt, buildCurrentDatePrompt } from '../agent/system-prompt.js'
import { buildCreateRoutineTool } from '../agent/routine-tools.js'
import { describeInstant, resolveUserZone } from '../agent/clock.js'
import { listRoutines } from '../db/routines.js'
import { describeRoutineSchedule } from './routines.js'
import { traceAgentRun } from '../agent/run-tracking.js'
import {
  LLM_CHANNEL_BOTS,
  AGENT_CHANNEL_BOT_GREETING,
  AGENT_RUN_TRACING,
  TOOL_NOT_FOUND_BEHAVIOR,
} from '../constants.js'

const GREETING_MAX_TURNS = 4

function fallbackGreeting(name, routines) {
  const greeting = `Hi! I'm ${name}. Tell me what you need and I'll get on it.`

  if (routines.length === 0) return greeting

  const list = routines.map(routine => `- **${routine.title}**: ${describeRoutineSchedule(routine)}`).join('\n')

  return `${greeting}\n\nI set up these routines from your description:\n\n${list}`
}

async function loadCreatedRoutines(bot, userId) {
  try {
    return await listRoutines({ botId: bot.id, userId })
  } catch (err) {
    console.error(`[bots] Failed to load the routines of bot ${bot.id} for its fallback greeting:`, err)
    return []
  }
}

async function writeGreeting(bot, { userId, timezone }) {
  const { zone, isUserTimezone } = resolveUserZone(timezone)
  const datePrompt = buildCurrentDatePrompt(describeInstant(new Date(), zone), { isUserTimezone })

  const { model, modelSettings } = await resolveModelForAgent({ channel: LLM_CHANNEL_BOTS })
  const agent = new Agent({
    name: bot.name,
    model,
    instructions: buildBotGreetingPrompt(bot, { datePrompt }),
    modelSettings,
    tools: [buildCreateRoutineTool({ botId: bot.id, userId, timezone: zone, profile: bot.profile })],
  })
  const result = await traceAgentRun({ name: bot.name, channel: AGENT_CHANNEL_BOT_GREETING, userId }, () =>
    run(agent, BOT_GREETING_TURN, {
      maxTurns: GREETING_MAX_TURNS,
      toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
      tracing: AGENT_RUN_TRACING,
    })
  )

  return typeof result.finalOutput === 'string' ? result.finalOutput.trim() : ''
}

export async function generateGreeting(bot, { userId, timezone }) {
  try {
    const greeting = await writeGreeting(bot, { userId, timezone })
    if (greeting) return greeting

    console.error(`[bots] The greeting of bot ${bot.id} came back empty.`)
  } catch (err) {
    console.error(`[bots] Failed to write the greeting of bot ${bot.id}:`, err)
  }

  return fallbackGreeting(bot.name, await loadCreatedRoutines(bot, userId))
}

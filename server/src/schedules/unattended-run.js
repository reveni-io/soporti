import { run } from '@openai/agents'
import { resolveModelForAgent } from '../llm/model.js'
import { createAgent } from '../agent/assistant.js'
import { buildTurnLimitPrompt } from '../agent/system-prompt.js'
import { buildSourcesFooter, isYoloMode, WRITE_TOOL_NAMES } from '../agent/sources.js'
import config from '../config.js'
import { getCustomInstructions } from '../db/users.js'
import { toolCallsFromResult } from '../agent/run-items.js'
import { toBotSkillParts } from '../agent/bot-skill-parts.js'
import { traceAgentRun, trackAgentRun } from '../agent/run-tracking.js'
import {
  LLM_CHANNEL_BOTS,
  AGENT_CHANNEL_SCHEDULE,
  NOTHING_TO_REPORT,
  EMPTY_ANSWER_ERROR,
  SUBAGENT_TOOL_PREFIX,
  AGENT_RUN_TRACING,
  TOOL_NOT_FOUND_BEHAVIOR,
} from '../constants.js'

const WRAP_UP_TURNS = 1
const SILENT_ANSWER_NOISE_RE = /[`'"*.,!?:;\s]/g

function buildTurnLimitNotice(maxTurns) {
  return `\n\n---\n_Stopped at the turn limit of ${maxTurns} turns: some items may not have been handled._`
}

function extractText(result) {
  const output = result?.finalOutput
  if (typeof output === 'string') return output
  return output == null ? '' : JSON.stringify(output)
}

export function isNothingToReport(answer) {
  return answer.replace(SILENT_ANSWER_NOISE_RE, '') === NOTHING_TO_REPORT
}

export function loadCustomInstructions(userId) {
  return getCustomInstructions(userId).catch(err => {
    console.error('[schedules] Failed to load custom instructions:', err.message)
    return null
  })
}

function buildWrapUp(agent, maxTurns, state) {
  return async function wrapUp({ context, runData }) {
    try {
      const { finalAnswerModelSettings } = await resolveModelForAgent({ channel: LLM_CHANNEL_BOTS })
      const wrapUpResult = await run(
        agent.clone({ modelSettings: finalAnswerModelSettings }),
        [...runData.history, { role: 'user', content: buildTurnLimitPrompt(maxTurns) }],
        { context, maxTurns: WRAP_UP_TURNS, toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR, tracing: AGENT_RUN_TRACING }
      )
      state.wrappedUp = true

      return { finalOutput: wrapUpResult.finalOutput }
    } catch (err) {
      console.error('[schedules] Failed to wrap up at the turn limit:', err)
      return undefined
    }
  }
}

function isReadOnlyTool(tool) {
  return !WRITE_TOOL_NAMES.includes(tool.name) && !tool.name.startsWith(SUBAGENT_TOOL_PREFIX)
}

function asReadOnly(agent, outputType) {
  return agent.clone({ tools: agent.tools.filter(isReadOnlyTool), outputType })
}

export async function runUnattended(task, { session = undefined, conversationId = null, guardCases = null } = {}) {
  const { sources, profile, userId, timezone, bot, customInstructions, input, question, readOnlyOutputType } = task
  const { askBot = null, handlingRequest = null, botRoutines = null, canWriteMemory } = task
  const { hasNoTools = false, keepsEveryRepo = false } = task
  const nestedToolCalls = []
  const nestedUsage = []
  const gmailWrites = []
  const botSkillEvents = []

  const created = await createAgent(sources, profile, {
    customInstructions: customInstructions ?? '',
    userId,
    onNestedToolCall: call => nestedToolCalls.push(call),
    onNestedUsage: usage => nestedUsage.push(usage),
    unattended: true,
    timezone,
    bot,
    guardCases,
    channel: LLM_CHANNEL_BOTS,
    askBot,
    handlingRequest,
    botRoutines,
    canWriteMemory,
    gmailWrites,
    onBotSkill: event => botSkillEvents.push(event),
    hasNoTools,
    keepsEveryRepo,
  })
  const agent = readOnlyOutputType ? asReadOnly(created, readOnlyOutputType) : created

  const { maxTurns } = config.schedules
  const state = { wrappedUp: false }

  const { result } = await trackAgentRun(
    {
      channel: AGENT_CHANNEL_SCHEDULE,
      userId,
      nestedUsage,
      nestedToolCalls,
      failureReason: runResult => (extractText(runResult).trim().length === 0 ? EMPTY_ANSWER_ERROR : null),
    },
    () => {
      return traceAgentRun({ sessionId: conversationId, userId, question }, () =>
        run(agent, input, {
          maxTurns,
          session,
          toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
          tracing: AGENT_RUN_TRACING,
          errorHandlers: { maxTurns: buildWrapUp(agent, maxTurns, state) },
        })
      )
    }
  )

  const answer = extractText(result)
  const footer = isYoloMode(sources) ? buildSourcesFooter([...toolCallsFromResult(result), ...nestedToolCalls]) : ''
  const notice = state.wrappedUp ? buildTurnLimitNotice(maxTurns) : ''

  return {
    result,
    answer,
    text: `${answer}${notice}${footer}`,
    wrappedUp: state.wrappedUp,
    gmailWrites,
    botSkills: toBotSkillParts(botSkillEvents),
  }
}

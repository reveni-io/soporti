import { buildUserTurn } from '../agent/user-turn.js'
import { buildBotTurnItems } from '../bots/bot-chat.js'
import { deleteLegalCases } from '../db/legal-cases.js'
import { toGuardPart } from '../guards/check.js'
import { conversationTarget, notifyUser } from '../push/notify.js'
import { collectInputItems, hasInputToReport } from './input-items.js'
import { runInputItems } from './input-run.js'
import { loadCustomInstructions, runUnattended } from './unattended-run.js'
import { LLM_CHANNEL_BOTS, SCHEDULE_INPUT_NOUNS } from '../constants.js'

const DEFAULT_NOTIFICATION_TITLE = 'Scheduled question'

function scheduleTask(schedule, customInstructions) {
  return {
    sources: Array.isArray(schedule.sources) ? schedule.sources : [],
    profile: schedule.profile,
    userId: schedule.userId,
    timezone: schedule.timezone,
    customInstructions,
    question: schedule.question,
  }
}

async function askQuestion(schedule, task, options) {
  const { result, answer, text, wrappedUp } = await runUnattended(
    { ...task, input: buildUserTurn(schedule.question) },
    options
  )

  return { lastResponseId: wrappedUp ? null : result?.lastResponseId, text, notification: answer }
}

function describeInputRun(collected, { many, origin }) {
  if (collected.items.length === 0) return `[This run could not read any new ${many} from ${origin}.]`

  return `[This run worked on ${collected.items.length} new ${many} from ${origin}.]`
}

function buildInputNote(schedule, collected) {
  return `${schedule.question}\n\n${describeInputRun(collected, SCHEDULE_INPUT_NOUNS[schedule.input.source])}`
}

function workThroughInput(schedule, collected) {
  return async function answerOnInput(task, { conversationId, guardCases }) {
    const outcome = await runInputItems(schedule, collected, input => {
      return runUnattended({ ...task, input }, { conversationId, guardCases })
    })

    return {
      lastResponseId: null,
      text: outcome.report,
      notification: outcome.summary,
      items: buildBotTurnItems(buildInputNote(schedule, collected), outcome.report),
    }
  }
}

async function answerSchedule(schedule, conversationStore, { conversation, answer }) {
  const { conversationId, session } = conversation
  const guardParts = []
  const guardCases = { conversationId, onChecked: result => guardParts.push(toGuardPart(result)) }

  try {
    const task = scheduleTask(schedule, await loadCustomInstructions(schedule.userId))
    const reply = await answer(task, { session, conversationId, guardCases })

    await conversationStore.saveTurn(conversationId, {
      lastResponseId: reply.lastResponseId,
      session,
      channel: LLM_CHANNEL_BOTS,
      unpersistedItems: reply.items,
      uiMessages: [
        { role: 'user', parts: [{ type: 'text', content: schedule.question }] },
        { role: 'assistant', parts: [{ type: 'text', content: reply.text }, ...guardParts] },
      ],
    })

    return reply.notification
  } catch (err) {
    await discardRun(conversationStore, { conversationId, userId: schedule.userId })
    throw err
  }
}

async function chooseAnswer(schedule) {
  if (!schedule.input) return (task, options) => askQuestion(schedule, task, options)

  const collected = await collectInputItems(schedule)
  if (!hasInputToReport(collected)) return null

  return workThroughInput(schedule, collected)
}

export async function runSchedule(schedule, conversationStore) {
  const answer = await chooseAnswer(schedule)
  if (!answer) return { conversationId: null }

  const conversation = await conversationStore.createScheduled(schedule.userId, schedule.id)
  const notification = await answerSchedule(schedule, conversationStore, { conversation, answer })

  await notifyUser(schedule.userId, {
    title: schedule.title || DEFAULT_NOTIFICATION_TITLE,
    body: notification,
    ...conversationTarget(conversation.conversationId),
  })

  return { conversationId: conversation.conversationId }
}

async function discardRun(conversationStore, { conversationId, userId }) {
  try {
    await deleteLegalCases(conversationId)
    await conversationStore.deleteWeb(conversationId, userId)
  } catch (cleanupErr) {
    console.error('[schedules] Failed to clean up a failed run:', cleanupErr.message)
  }
}

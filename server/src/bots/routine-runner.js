import { NOTHING_TO_REPORT, ROUTINE_RESULT_MAX_LENGTH, SCHEDULE_ONCE } from '../constants.js'
import { YOLO_SOURCE } from '../agent/sources.js'
import { buildRoutineRunTurn } from '../agent/system-prompt.js'
import { getBot, incrementBotUnread } from '../db/bots.js'
import { storeRoutineResult } from '../db/routines.js'
import { botTarget, notifyUser } from '../push/notify.js'
import { collectInputItems } from '../schedules/input-items.js'
import { runInputItems } from '../schedules/input-run.js'
import { isNothingToReport, loadCustomInstructions, runUnattended } from '../schedules/unattended-run.js'
import { appendToBotChat, buildBotTurnItems } from './bot-chat.js'
import { bindBotRequests } from './bot-requests.js'
import { describeRoutineSchedule, describeRunTime } from './routines.js'

const RETRYING_FAILURE = 'I could not run this routine. I will try again at its next scheduled time.'
const ONE_OFF_FAILURE = 'I could not run this routine.'

function routinePart(schedule) {
  return { type: 'routine', routineId: schedule.id, title: schedule.title }
}

function describePreviousRunTime(schedule) {
  if (!schedule.lastRunAt) return { previousRunAt: null, previousRunSeconds: null }

  return {
    previousRunAt: describeRunTime(schedule.lastRunAt, schedule.timezone),
    previousRunSeconds: Math.floor(new Date(schedule.lastRunAt).getTime() / 1000),
  }
}

function buildRoutineInput(schedule) {
  return buildRoutineRunTurn({
    title: schedule.title,
    schedule: describeRoutineSchedule(schedule),
    instruction: schedule.question,
    previousReport: schedule.lastResult,
    ...describePreviousRunTime(schedule),
  })
}

function buildRoutineNote(schedule, startedAt) {
  const ranAt = describeRunTime(startedAt, schedule.timezone)

  return `[Routine "${schedule.title}" ran at ${ranAt}. Its instruction: ${schedule.question}]`
}

function routineTask(schedule, bot, { conversationStore, customInstructions }) {
  return {
    sources: [YOLO_SOURCE],
    profile: bot.profile,
    userId: schedule.userId,
    timezone: schedule.timezone,
    bot: { id: bot.id, name: bot.name, description: bot.description },
    customInstructions,
    question: schedule.question,
    askBot: bindBotRequests(conversationStore, { userId: schedule.userId, timezone: schedule.timezone, from: bot }),
  }
}

async function runRoutineAgent(schedule, { conversationId, task }) {
  const outcome = await runUnattended({ ...task, input: buildRoutineInput(schedule) }, { conversationId })

  return { ...outcome, notification: outcome.answer }
}

async function runRoutineOnInput(schedule, collected, { conversationId, task }) {
  const outcome = await runInputItems(schedule, collected, input =>
    runUnattended({ ...task, input, canWriteMemory: false }, { conversationId })
  )

  return {
    answer: outcome.isNothingToDo ? NOTHING_TO_REPORT : outcome.report,
    text: outcome.report,
    notification: outcome.summary,
  }
}

async function buildRunContext(schedule, bot, { conversationId, conversationStore }) {
  const customInstructions = await loadCustomInstructions(schedule.userId)

  return { conversationId, task: routineTask(schedule, bot, { conversationStore, customInstructions }) }
}

async function runRoutine(schedule, bot, scope) {
  if (!schedule.input) return runRoutineAgent(schedule, await buildRunContext(schedule, bot, scope))

  const collected = await collectInputItems(schedule)
  if (collected.items.length === 0) return null

  return runRoutineOnInput(schedule, collected, await buildRunContext(schedule, bot, scope))
}

async function reportFailure(conversationStore, conversation, schedule) {
  const content = schedule.frequency === SCHEDULE_ONCE ? ONE_OFF_FAILURE : RETRYING_FAILURE

  await appendToBotChat(conversationStore, conversation, {
    parts: [routinePart(schedule), { type: 'error', content }],
  })
  await incrementBotUnread(schedule.botId)
}

async function postAnswer(conversationStore, conversation, { schedule, outcome, startedAt }) {
  const report = outcome.answer.slice(0, ROUTINE_RESULT_MAX_LENGTH)

  await appendToBotChat(conversationStore, conversation, {
    parts: [routinePart(schedule), { type: 'text', content: outcome.text }],
    items: buildBotTurnItems(buildRoutineNote(schedule, startedAt), report),
  })
  await Promise.all([incrementBotUnread(schedule.botId), storeRoutineResult(schedule.id, report)])
}

function notifyOwner(schedule, bot, body) {
  return notifyUser(schedule.userId, { title: bot.name, body, ...botTarget(bot.id) })
}

async function runOrReportFailure(conversationStore, conversation, { schedule, bot }) {
  try {
    return await runRoutine(schedule, bot, { conversationId: conversation.conversationId, conversationStore })
  } catch (err) {
    await reportFailure(conversationStore, conversation, schedule).catch(reportErr => {
      console.error('[bots] Failed to report a failed routine run in the chat:', reportErr)
    })
    await notifyOwner(schedule, bot, `The routine "${schedule.title}" could not run.`)
    throw err
  }
}

export async function runBotRoutine(schedule, conversationStore) {
  const bot = await getBot(schedule.botId, schedule.userId)
  if (!bot) throw new Error(`Bot ${schedule.botId} was not found.`)

  const startedAt = new Date()
  const conversation = await conversationStore.resolveBot(bot.id, schedule.userId)
  const outcome = await runOrReportFailure(conversationStore, conversation, { schedule, bot })
  if (!outcome || isNothingToReport(outcome.answer)) return { posted: false }

  await postAnswer(conversationStore, conversation, { schedule, outcome, startedAt })
  await notifyOwner(schedule, bot, outcome.notification)

  return { posted: true }
}

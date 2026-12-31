import { NOTHING_TO_REPORT, ROUTINE_RESULT_MAX_LENGTH, SCHEDULE_ONCE } from '../constants.js'
import { YOLO_SOURCE } from '../agent/sources.js'
import { toBotSkillParts } from '../agent/bot-skill-parts.js'
import { buildRoutineRunTurn } from '../agent/system-prompt.js'
import { getBot, incrementBotUnread } from '../db/bots.js'
import { storeRoutineResult } from '../db/routines.js'
import { botTarget, notifyUser } from '../push/notify.js'
import { collectInputItems, hasInputToReport } from '../schedules/input-items.js'
import { runInputItems } from '../schedules/input-run.js'
import { isNothingToReport, loadCustomInstructions, runUnattended } from '../schedules/unattended-run.js'
import { appendToBotChat, buildBotTurnItems } from './bot-chat.js'
import { bindBotRequests } from './bot-requests.js'
import { bindRoutineLaunches } from './routine-launches.js'
import { describeMissingSkills, loadRoutineSkills, usedSkillEvents } from './routine-skills.js'
import { describeRoutineSchedule, describeRunTime } from './routines.js'

const RETRYING_FAILURE = 'I could not run this routine. I will try again at its next scheduled time.'
const ONE_OFF_FAILURE = 'I could not run this routine.'

function routinePart(schedule, launchedBy) {
  const part = { type: 'routine', routineId: schedule.id, title: schedule.title }
  if (!launchedBy) return part

  return { ...part, launchedBy }
}

function describePreviousRunTime(schedule) {
  if (!schedule.lastRunAt) return { previousRunAt: null, previousRunSeconds: null }

  return {
    previousRunAt: describeRunTime(schedule.lastRunAt, schedule.timezone),
    previousRunSeconds: Math.floor(new Date(schedule.lastRunAt).getTime() / 1000),
  }
}

function buildRoutineInput(schedule, skills) {
  return buildRoutineRunTurn({
    title: schedule.title,
    schedule: describeRoutineSchedule(schedule),
    instruction: schedule.question,
    skills,
    previousReport: schedule.lastResult,
    ...describePreviousRunTime(schedule),
  })
}

function buildRoutineNote(schedule, { startedAt, launchedBy }) {
  const ranAt = describeRunTime(startedAt, schedule.timezone)
  const starter = launchedBy ? `, started by ${launchedBy}` : ''

  return `[Routine "${schedule.title}" ran at ${ranAt}${starter}. Its instruction: ${schedule.question}]`
}

function bindLaunches(schedule, bot, { conversationStore, launch }) {
  if (schedule.input || launch.launchedBy || !launch.launchRoutine) return null

  return bindRoutineLaunches(launch.launchRoutine, { conversationStore, userId: schedule.userId, from: bot })
}

function routineTask(schedule, bot, { conversationStore, customInstructions, launch }) {
  const { userId, timezone } = schedule
  const canWriteMemory = !schedule.input

  return {
    sources: [YOLO_SOURCE],
    profile: bot.profile,
    userId,
    timezone,
    canWriteMemory,
    bot: { id: bot.id, name: bot.name, description: bot.description },
    customInstructions,
    question: schedule.question,
    askBot: bindBotRequests(conversationStore, { userId, timezone, from: bot, canWriteMemory }),
    botRoutines: bindLaunches(schedule, bot, { conversationStore, launch }),
  }
}

function withNamedSkills(outcome, named) {
  return {
    ...outcome,
    text: `${outcome.text}${describeMissingSkills(named.missing)}`,
    botSkills: toBotSkillParts([...usedSkillEvents(named.skills), ...outcome.botSkills]),
  }
}

async function runRoutineAgent(schedule, { conversationId, task, named }) {
  const input = buildRoutineInput(schedule, named.skills)
  const outcome = await runUnattended({ ...task, input }, { conversationId })

  return withNamedSkills({ ...outcome, notification: outcome.answer }, named)
}

async function runRoutineOnInput(schedule, collected, { conversationId, task, named }) {
  const runs = []
  const runAgent = async input => {
    const run = await runUnattended({ ...task, input }, { conversationId })
    runs.push(run)

    return run
  }

  const outcome = await runInputItems(schedule, collected, runAgent, { skills: named.skills })
  const loaded = runs.length > 0 ? named : { ...named, skills: [] }

  return withNamedSkills(
    {
      answer: outcome.isNothingToDo ? NOTHING_TO_REPORT : outcome.report,
      text: outcome.report,
      notification: outcome.summary,
      botSkills: runs.flatMap(run => run.botSkills),
    },
    loaded
  )
}

async function buildRunContext(schedule, bot, { conversationId, conversationStore, launch }) {
  const [customInstructions, named] = await Promise.all([
    loadCustomInstructions(schedule.userId),
    loadRoutineSkills(schedule),
  ])

  return { conversationId, named, task: routineTask(schedule, bot, { conversationStore, customInstructions, launch }) }
}

async function runRoutine(schedule, bot, scope) {
  if (!schedule.input) return runRoutineAgent(schedule, await buildRunContext(schedule, bot, scope))

  const collected = await collectInputItems(schedule)
  if (!hasInputToReport(collected)) return null

  return runRoutineOnInput(schedule, collected, await buildRunContext(schedule, bot, scope))
}

function describeFailure(schedule) {
  if (schedule.frequency === SCHEDULE_ONCE || schedule.paused) return ONE_OFF_FAILURE

  return RETRYING_FAILURE
}

async function reportFailure(conversationStore, conversation, { schedule, launch }) {
  await appendToBotChat(conversationStore, conversation, {
    parts: [routinePart(schedule, launch.launchedBy), { type: 'error', content: describeFailure(schedule) }],
  })
  await incrementBotUnread(schedule.botId)
}

async function postAnswer(conversationStore, conversation, { schedule, outcome, startedAt, launch }) {
  const report = outcome.answer.slice(0, ROUTINE_RESULT_MAX_LENGTH)
  const { launchedBy } = launch

  await appendToBotChat(conversationStore, conversation, {
    parts: [routinePart(schedule, launchedBy), ...outcome.botSkills, { type: 'text', content: outcome.text }],
    items: buildBotTurnItems(buildRoutineNote(schedule, { startedAt, launchedBy }), report),
  })
  await Promise.all([incrementBotUnread(schedule.botId), storeRoutineResult(schedule.id, report)])
}

function notifyOwner(schedule, bot, body) {
  return notifyUser(schedule.userId, { title: bot.name, body, ...botTarget(bot.id) })
}

async function runOrReportFailure(conversationStore, conversation, { schedule, bot, launch }) {
  try {
    return await runRoutine(schedule, bot, { conversationId: conversation.conversationId, conversationStore, launch })
  } catch (err) {
    await reportFailure(conversationStore, conversation, { schedule, launch }).catch(reportErr => {
      console.error('[bots] Failed to report a failed routine run in the chat:', reportErr)
    })
    await notifyOwner(schedule, bot, `The routine "${schedule.title}" could not run.`)
    throw err
  }
}

export async function runBotRoutine(schedule, conversationStore, { launchedBy = null, launchRoutine = null } = {}) {
  const bot = await getBot(schedule.botId, schedule.userId)
  if (!bot) throw new Error(`Bot ${schedule.botId} was not found.`)

  const launch = { launchedBy, launchRoutine }
  const startedAt = new Date()
  const conversation = await conversationStore.resolveBot(bot.id, schedule.userId)
  const outcome = await runOrReportFailure(conversationStore, conversation, { schedule, bot, launch })
  if (!outcome || isNothingToReport(outcome.answer)) return { posted: false }

  await postAnswer(conversationStore, conversation, { schedule, outcome, startedAt, launch })
  await notifyOwner(schedule, bot, outcome.notification)

  return { posted: true }
}

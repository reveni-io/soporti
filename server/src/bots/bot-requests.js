import { DEFAULT_TIMEZONE, ROUTINE_RESULT_MAX_LENGTH, SOPORTI_NAME } from '../constants.js'
import { YOLO_SOURCE } from '../agent/sources.js'
import { buildBotRequestTurn } from '../agent/system-prompt.js'
import { getBot, incrementBotUnread } from '../db/bots.js'
import { botTarget, notifyUser } from '../push/notify.js'
import { loadCustomInstructions, runUnattended } from '../schedules/unattended-run.js'
import { appendToBotChat, buildBotTurnItems } from './bot-chat.js'
import { describeRoutineSchedule, describeRunTime } from './routines.js'

const FAILURE_CONTENT = 'I could not handle this request.'
const READ_ONLY_OUTPUT = 'text'

const ROUTINE_FIELDS = [
  { label: 'Title', read: routine => routine.title },
  { label: 'Schedule', read: describeRoutineSchedule },
  { label: 'Status', read: routine => (routine.paused ? 'paused' : 'active') },
]

function describeRequester(from) {
  if (!from) return { botId: null, name: SOPORTI_NAME, isBot: false }

  return { botId: from.id, name: from.name, isBot: true }
}

function quote(text) {
  return text
    .split('\n')
    .map(line => `> ${line}`)
    .join('\n')
}

function requestPart({ requester, message }) {
  return { type: 'bot_request', fromBotId: requester.botId, fromName: requester.name, message }
}

function buildRequestNote({ requester, message, startedAt, timezone }) {
  const sentAt = describeRunTime(startedAt, timezone ?? DEFAULT_TIMEZONE)

  return `[Request from ${requester.name} at ${sentAt}: ${message}]`
}

function answerEntry(request, outcome) {
  if (!outcome) return { parts: [requestPart(request), { type: 'error', content: FAILURE_CONTENT }] }

  return {
    parts: [requestPart(request), ...outcome.botSkills, { type: 'text', content: outcome.text }],
    items: buildBotTurnItems(buildRequestNote(request), outcome.answer.slice(0, ROUTINE_RESULT_MAX_LENGTH)),
  }
}

function describeFieldChanges({ before, after }) {
  return ROUTINE_FIELDS.filter(field => field.read(before) !== field.read(after)).map(
    field => `- **${field.label}:** ${field.read(before)} → ${field.read(after)}`
  )
}

function describeInstructionChange({ before, after }) {
  if (before.instruction === after.instruction) return []

  return [
    `**Instruction before:**\n\n${quote(before.instruction)}`,
    `**Instruction now:**\n\n${quote(after.instruction)}`,
  ]
}

function describeRoutineChange(requester, change) {
  const fields = describeFieldChanges(change)
  const instruction = describeInstructionChange(change)
  if (fields.length === 0 && instruction.length === 0) return null

  const summary = fields.length > 0 ? [fields.join('\n')] : []

  return [`${requester.name} asked me to change this routine.`, ...summary, ...instruction].join('\n\n')
}

async function attempt(failure, task) {
  try {
    await task()
  } catch (err) {
    console.error(failure, err)
  }
}

async function announceRoutineChange(conversationStore, request, change) {
  const content = describeRoutineChange(request.requester, change)
  if (!content) return

  const { bot, conversation, requester, userId } = request
  const { after } = change

  await attempt(`[bots] Failed to announce a routine change in the chat of bot ${bot.id}:`, async () => {
    await appendToBotChat(conversationStore, conversation, {
      parts: [
        { type: 'routine', routineId: after.id, title: after.title },
        { type: 'text', content },
      ],
    })
    await incrementBotUnread(bot.id)
  })
  await notifyUser(userId, {
    title: bot.name,
    body: `${requester.name} changed the routine "${after.title}".`,
    ...botTarget(bot.id),
  })
}

async function recordRequest(conversationStore, request, outcome) {
  await attempt(`[bots] Failed to record a request in the chat of bot ${request.bot.id}:`, async () => {
    await appendToBotChat(conversationStore, request.conversation, answerEntry(request, outcome))
    await incrementBotUnread(request.bot.id)
  })

  for (const change of request.changes) {
    await announceRoutineChange(conversationStore, request, change)
  }
}

function recordInBackground(conversationStore, request, outcome) {
  recordRequest(conversationStore, request, outcome).catch(err => {
    console.error(`[bots] Failed to record a request in the chat of bot ${request.bot.id}:`, err)
  })
}

async function runRequestAgent(request) {
  const { bot, userId, timezone, requester, message, conversation, changes, isReadOnly, canWriteMemory } = request
  const customInstructions = await loadCustomInstructions(userId)

  return runUnattended(
    {
      sources: [YOLO_SOURCE],
      profile: bot.profile,
      userId,
      timezone,
      bot: { id: bot.id, name: bot.name, description: bot.description },
      customInstructions,
      input: buildBotRequestTurn({ requester, message }),
      question: message,
      handlingRequest: isReadOnly ? null : { onRoutineChanged: change => changes.push(change) },
      readOnlyOutputType: isReadOnly ? READ_ONLY_OUTPUT : null,
      canWriteMemory: isReadOnly ? false : canWriteMemory,
    },
    { conversationId: conversation.conversationId }
  )
}

function recordUnlessSilent(conversationStore, request, outcome) {
  if (request.isRecorded) recordInBackground(conversationStore, request, outcome)
}

export async function askBot(
  { userId, timezone, from, canWriteMemory, botId, message, isReadOnly = false, isRecorded = true },
  conversationStore
) {
  const bot = await getBot(botId, userId)
  if (!bot) throw new Error(`Bot ${botId} was not found.`)

  const conversation = await conversationStore.resolveBot(bot.id, userId)
  const request = {
    bot,
    userId,
    timezone,
    message,
    conversation,
    canWriteMemory,
    requester: describeRequester(from),
    startedAt: new Date(),
    changes: [],
    isReadOnly,
    isRecorded,
  }

  try {
    const outcome = await runRequestAgent(request)
    recordUnlessSilent(conversationStore, request, outcome)

    return { answer: outcome.answer }
  } catch (err) {
    recordUnlessSilent(conversationStore, request, null)
    throw err
  }
}

export function bindBotRequests(conversationStore, { userId, timezone, from, canWriteMemory }) {
  return ({ botId, message }) => askBot({ userId, timezone, from, canWriteMemory, botId, message }, conversationStore)
}

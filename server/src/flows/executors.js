import { interrupt } from '@langchain/langgraph'
import { z } from 'zod'
import { DEFAULT_PROFILE } from '../agent/system-prompt.js'
import { askBot } from '../bots/bot-requests.js'
import { findUserByEmail } from '../db/users.js'
import { loadCustomInstructions, runUnattended } from '../schedules/unattended-run.js'
import { createDraft, sendEmail } from '../gmail/client.js'
import { postMessage } from '../slack/client.js'
import { postInternalNote } from '../zendesk/client.js'
import { FLOW_AGAIN_PORT, FLOW_WHOLE_REFERENCE_RE } from '../constants.js'
import { findDraftingAgent } from './graph.js'
import { fillReferences } from './references.js'

const COMPARISONS = {
  is: (actual, expected) => actual === expected,
  is_not: (actual, expected) => actual !== expected,
  contains: (actual, expected) => actual.includes(expected),
}

const NOTES_KEY = '_notes'
const TEST_BOT_ANSWER = 'A test does not ask the bot. Its answer goes here when the flow runs for real.'

let conversationStore = null
const SENT_BACK = 'A person read what you wrote last time and sent it back with this note:'

function normalize(text) {
  return text.trim().toLowerCase()
}

function buildOutputType(names) {
  return z.object(Object.fromEntries(names.map(name => [name, z.string()])))
}

function buildPrompt(block, run) {
  const prompt = run.fill(block.values.prompt)
  const note = run.outputs[NOTES_KEY]?.[block.ref]

  return note ? `${prompt}\n\n${SENT_BACK} ${note}` : prompt
}

async function runAgentBlock(block, run) {
  const { sources, outputs } = block.values
  const question = buildPrompt(block, run)

  const { result } = await runUnattended({
    sources,
    profile: DEFAULT_PROFILE,
    userId: run.userId,
    customInstructions: await loadCustomInstructions(run.userId),
    input: question,
    question,
    readOnlyOutputType: buildOutputType(outputs),
  })

  return { values: result.finalOutput, port: 'out', got: question }
}

async function askABot(block, run) {
  const message = run.fill(block.values.prompt)

  if (run.isTest) return { values: { answer: TEST_BOT_ANSWER }, port: 'out', got: message }

  const request = { userId: run.userId, timezone: null, from: null, botId: Number(block.values.bot.id), message }
  const { answer } = await askBot(request, conversationStore)

  return { values: { answer }, port: 'out', got: message }
}

function checkCondition(block, run) {
  const { field, operator, value } = block.values
  const passes = COMPARISONS[operator](normalize(run.fill(field)), normalize(value))

  return { values: {}, port: passes ? 'yes' : 'no' }
}

async function postSlackMessage(block, run) {
  const posted = await postMessage(block.values.channel, run.fill(block.values.text))

  return { values: { link: posted.permalink ?? '' }, port: 'out' }
}

async function postZendeskNote(block, run) {
  const note = await postInternalNote(run.userId, run.trigger.id, run.fill(block.values.text))

  return { values: { link: note.url }, port: 'out' }
}

async function replyByEmail(block, run) {
  const reply = { threadId: run.trigger.id, body: run.fill(block.values.text), replyAll: false }
  const written =
    block.values.how === 'send' ? await sendEmail(run.userId, reply) : await createDraft(run.userId, reply)

  return { values: { link: written.url }, port: 'out' }
}

function unlessTesting(send) {
  return function sendOrShow(block, run) {
    if (!run.isTest) return send(block, run)

    return { values: { text: run.fill(block.values.text) }, port: 'out' }
  }
}

async function findWhoAnswers(block, run) {
  if (run.isTest || !block.values.who) return run.userId

  const user = await findUserByEmail(block.values.who)

  if (!user) throw new Error(`Nobody in Soporti signs in with ${block.values.who}.`)

  return user.id
}

function findEditedField(text, run) {
  const match = FLOW_WHOLE_REFERENCE_RE.exec(text.trim())

  if (!match || !run.refs.includes(match[1])) return null

  return { ref: match[1], field: match[2] }
}

function sendBack(block, run, { text, note }) {
  const agent = findDraftingAgent(run.graph, block.id)

  if (!agent) return { values: { text }, stop: `The agent that wrote "${block.title}" is no longer in the flow.` }

  const notes = { ...run.outputs[NOTES_KEY], [agent.ref]: note }

  return { values: { text, note }, goTo: agent.id, updates: { [NOTES_KEY]: notes } }
}

async function askForYes(block, run) {
  const text = run.fill(block.values.text)
  const edited = findEditedField(block.values.text, run)
  const userId = await findWhoAnswers(block, run)
  const answer = interrupt({ blockId: block.id, userId, text, isEditable: Boolean(edited) })

  if (answer.late) return { values: { text }, port: 'no' }
  if (answer.port === FLOW_AGAIN_PORT) return sendBack(block, run, { text, note: answer.note })

  const said = edited ? answer.text : text
  const updates = edited ? { [edited.ref]: { ...run.outputs[edited.ref], [edited.field]: said } } : {}

  return { values: { text: said }, port: answer.port, updates }
}

async function askQuestion(block, run) {
  const text = run.fill(block.values.text)
  const userId = await findWhoAnswers(block, run)
  const answer = interrupt({ blockId: block.id, userId, text, isEditable: true })

  if (answer.late) return { values: {}, stop: `"${block.title}" got no answer in time.` }
  if (answer.stop) return { values: {}, stop: `You stopped the run at "${block.title}".` }

  return { values: { answer: answer.text }, port: 'out' }
}

function waitAWhile(block, run) {
  if (!run.isTest) interrupt({ blockId: block.id, userId: run.userId, text: '', isEditable: false })

  return { values: {}, port: 'out' }
}

function startWithTrigger(_block, run) {
  return { values: run.trigger, port: 'out' }
}

const EXECUTORS = {
  zendesk_tickets: startWithTrigger,
  gmail_emails: startWithTrigger,
  schedule: startWithTrigger,
  agent: runAgentBlock,
  bot: askABot,
  condition: checkCondition,
  approval: askForYes,
  question: askQuestion,
  wait: waitAWhile,
  slack_message: unlessTesting(postSlackMessage),
  zendesk_note: unlessTesting(postZendeskNote),
  gmail_reply: unlessTesting(replyByEmail),
}

export function setFlowConversationStore(store) {
  conversationStore = store
}

export function createExecutor({ userId, trigger, graph, isTest }) {
  const refs = graph.blocks.map(block => block.ref)

  return function execute(block, outputs) {
    const fill = text => fillReferences(text, { refs, outputs })

    return EXECUTORS[block.type](block, { userId, trigger, fill, refs, graph, outputs, isTest })
  }
}

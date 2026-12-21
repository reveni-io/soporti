import { interrupt } from '@langchain/langgraph'
import { z } from 'zod'
import { DEFAULT_PROFILE } from '../agent/system-prompt.js'
import { findUserByEmail } from '../db/users.js'
import { loadCustomInstructions, runUnattended } from '../schedules/unattended-run.js'
import { postMessage } from '../slack/client.js'
import { postInternalNote } from '../zendesk/client.js'
import { fillReferences } from './references.js'

const COMPARISONS = {
  is: (actual, expected) => actual === expected,
  is_not: (actual, expected) => actual !== expected,
  contains: (actual, expected) => actual.includes(expected),
}

const WHOLE_REFERENCE_RE = /^@([a-z][a-z0-9_]{0,29})\.([a-z][a-z0-9_]{0,29})$/

function normalize(text) {
  return text.trim().toLowerCase()
}

function buildOutputType(names) {
  return z.object(Object.fromEntries(names.map(name => [name, z.string()])))
}

async function runAgentBlock(block, run) {
  const { prompt, sources, outputs } = block.values
  const question = run.fill(prompt)

  const { result } = await runUnattended({
    sources,
    profile: DEFAULT_PROFILE,
    userId: run.userId,
    customInstructions: await loadCustomInstructions(run.userId),
    input: question,
    question,
    readOnlyOutputType: buildOutputType(outputs),
  })

  return { values: result.finalOutput, port: 'out' }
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
  const match = WHOLE_REFERENCE_RE.exec(text.trim())

  if (!match || !run.refs.includes(match[1])) return null

  return { ref: match[1], field: match[2] }
}

async function askForYes(block, run) {
  const text = run.fill(block.values.text)
  const edited = findEditedField(block.values.text, run)
  const userId = await findWhoAnswers(block, run)
  const answer = interrupt({ blockId: block.id, userId, text, isEditable: Boolean(edited) })

  if (answer.late) return { values: { text }, port: 'no' }

  const said = edited ? answer.text : text
  const updates = edited ? { [edited.ref]: { ...run.outputs[edited.ref], [edited.field]: said } } : {}

  return { values: { text: said }, port: answer.port, updates }
}

async function askQuestion(block, run) {
  const text = run.fill(block.values.text)
  const userId = await findWhoAnswers(block, run)
  const answer = interrupt({ blockId: block.id, userId, text, isEditable: true })

  if (answer.late) return { values: {}, stop: `"${block.title}" got no answer in time.` }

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
  schedule: startWithTrigger,
  agent: runAgentBlock,
  condition: checkCondition,
  approval: askForYes,
  question: askQuestion,
  wait: waitAWhile,
  slack_message: unlessTesting(postSlackMessage),
  zendesk_note: unlessTesting(postZendeskNote),
}

export function createExecutor({ userId, trigger, refs, isTest }) {
  return function execute(block, outputs) {
    const fill = text => fillReferences(text, { refs, outputs })

    return EXECUTORS[block.type](block, { userId, trigger, fill, refs, outputs, isTest })
  }
}

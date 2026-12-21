import { z } from 'zod'
import { DEFAULT_PROFILE } from '../agent/system-prompt.js'
import { loadCustomInstructions, runUnattended } from '../schedules/unattended-run.js'
import { postMessage } from '../slack/client.js'
import { postInternalNote } from '../zendesk/client.js'
import { fillReferences } from './references.js'

const COMPARISONS = {
  is: (actual, expected) => actual === expected,
  is_not: (actual, expected) => actual !== expected,
  contains: (actual, expected) => actual.includes(expected),
}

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

function startWithTrigger(_block, run) {
  return { values: run.trigger, port: 'out' }
}

const EXECUTORS = {
  zendesk_tickets: startWithTrigger,
  schedule: startWithTrigger,
  agent: runAgentBlock,
  condition: checkCondition,
  slack_message: postSlackMessage,
  zendesk_note: postZendeskNote,
}

export function createExecutor({ userId, trigger, refs }) {
  return function execute(block, outputs) {
    const fill = text => fillReferences(text, { refs, outputs })

    return EXECUTORS[block.type](block, { userId, trigger, fill })
  }
}

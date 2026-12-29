import { buildInputItemsPrompt, buildInputTaskPrompt } from '../agent/system-prompt.js'
import {
  LLM_CHANNEL_BOTS,
  SCHEDULE_INPUT_ALL,
  SCHEDULE_INPUT_CUT_MARKER,
  SCHEDULE_INPUT_GMAIL,
  SCHEDULE_INPUT_NOUNS,
} from '../constants.js'
import { finishItems, settleTemporaryFailures } from '../db/schedule-input-items.js'
import { cacheBreakpoint } from '../llm/model.js'
import { mapWithConcurrency } from '../review/concurrency.js'
import { describeInputItem } from './input-items.js'
import { failedWritesOfOne, failedWriteVerbs, isRetryable, pendingAfterWrites } from './input-writes.js'
import { isNothingToReport } from './unattended-run.js'

const EACH_CONCURRENCY = 3
const DESCRIBE_CONCURRENCY = 3
const ITEM_MAX_CHARS = 30_000
const BATCH_MAX_CHARS = 300_000
const ERROR_MAX_CHARS = 300
const CUT_NOTICE = `\n…${SCHEDULE_INPUT_CUT_MARKER}`
const TURN_LIMIT_ERROR = 'The run hit its turn limit before it finished.'
const LINK_LABEL_RE = /[[\]]/g

function fitContent(content, budget) {
  if (content.length <= budget) return content

  return `${content.slice(0, budget)}${CUT_NOTICE}`
}

async function withContent(schedule, item, budget) {
  return { ...item, content: fitContent(await describeInputItem(schedule, item, budget), budget) }
}

function buildAgentInput(schedule, items, breakpoint) {
  const { question: instruction, input } = schedule
  const task = buildInputTaskPrompt({ instruction, source: input.source, mode: input.mode })

  return [
    {
      role: 'user',
      content: [
        { type: 'input_text', text: task, ...breakpoint },
        { type: 'input_text', text: buildInputItemsPrompt({ source: input.source, items }) },
      ],
    },
  ]
}

function countLabel(count, nouns) {
  return `${count} ${count === 1 ? nouns.one : nouns.many}`
}

function linkTo(item) {
  return `[${item.label.replace(LINK_LABEL_RE, '')}](${item.url})`
}

function noticeLines(notices) {
  return notices.map(notice => `_${notice}_`)
}

function gmailWritesOf(schedule, gmailWrites) {
  return schedule.input.source === SCHEDULE_INPUT_GMAIL ? gmailWrites : []
}

async function holdBack(schedule, item, { text, failedWrites }) {
  if (isRetryable({ item, failures: failedWrites })) await settleTemporaryFailures(schedule.id, [item.key])

  return { item, text, failedWrites }
}

async function runItem(schedule, item, { runAgent, breakpoint }) {
  try {
    const described = await withContent(schedule, item, ITEM_MAX_CHARS)
    const { answer, text, wrappedUp, gmailWrites } = await runAgent(buildAgentInput(schedule, [described], breakpoint))
    if (wrappedUp) return { item, error: TURN_LIMIT_ERROR }

    const failedWrites = failedWritesOfOne(gmailWritesOf(schedule, gmailWrites))
    if (failedWrites.length > 0) return holdBack(schedule, item, { text, failedWrites })

    await finishItems(schedule.id, [item.key])

    return { item, text, isNothingToDo: isNothingToReport(answer) }
  } catch (err) {
    console.error(`[schedules] Failed to process ${item.key} of schedule ${schedule.id}:`, err)
    return { item, error: err.message.slice(0, ERROR_MAX_CHARS) }
  }
}

async function runEach(schedule, items, options) {
  const [first, ...rest] = items
  const leader = await runItem(schedule, first, options)
  const followers = await mapWithConcurrency(rest, EACH_CONCURRENCY, item => runItem(schedule, item, options))
  const results = [leader, ...followers]

  if (results.every(result => result.error)) {
    throw new Error(`No ${options.nouns.one} could be processed. The first error: ${leader.error}`)
  }

  return results
}

function summarizeEach(results, nouns) {
  const failed = results.filter(result => result.error || result.failedWrites).length
  const idle = results.filter(result => result.isNothingToDo).length
  const done = results.length - failed - idle
  const parts = [
    countLabel(results.length, nouns),
    done > 0 && `${done} done`,
    idle > 0 && `${idle} with nothing to do`,
    failed > 0 && `${failed} failed`,
  ]

  return parts.filter(Boolean).join(' · ')
}

function notDoneLine(failedWrites) {
  return `_Not marked as done: Gmail could not ${failedWriteVerbs(failedWrites).join(' and ')}._`
}

function eachSection(result) {
  const heading = `### ${linkTo(result.item)}`

  if (result.error) return `${heading}\n\nCould not finish: ${result.error}`
  if (result.failedWrites) return `${heading}\n\n${result.text}\n\n${notDoneLine(result.failedWrites)}`

  return `${heading}\n\n${result.text}`
}

function buildEachReport(results, { summary, notices }) {
  const idle = results.filter(result => result.isNothingToDo)
  const sections = results.filter(result => !result.isNothingToDo).map(eachSection)
  const idleLine = idle.length > 0 ? [`Nothing to do on ${idle.map(result => linkTo(result.item)).join(', ')}.`] : []

  return [`**${summary}**`, ...sections, ...idleLine, ...noticeLines(notices)].join('\n\n')
}

async function reportEach(schedule, { items, notices }, options) {
  const results = await runEach(schedule, items, options)
  const summary = summarizeEach(results, options.nouns)

  return {
    report: buildEachReport(results, { summary, notices }),
    summary,
    isNothingToDo: results.every(result => result.isNothingToDo),
  }
}

function failedWritesOutcome(text, { items, nouns, pending, failures }) {
  const verbs = failedWriteVerbs(failures).join(' or ')
  const links = pending.map(linkTo).join(', ')
  const notice = `_Gmail could not ${verbs} during this run, so these were not marked as done: ${links}._`
  const done = items.length - pending.length
  const summary = [countLabel(items.length, nouns), done > 0 && `${done} done`, `${pending.length} failed`]

  return { body: [text, notice], summary: summary.filter(Boolean).join(' · '), isNothingToDo: false }
}

function batchOutcome({ answer, text, wrappedUp }, { items, nouns, unfinished }) {
  if (unfinished.pending.length > 0) return failedWritesOutcome(text, { items, nouns, ...unfinished })

  const isNothingToDo = isNothingToReport(answer)
  const count = countLabel(items.length, nouns)
  const retryLine = wrappedUp ? [`_The ${nouns.many} it did not get to are tried again in the next run._`] : []

  if (isNothingToDo)
    return { body: ['Nothing to do on any of them.'], summary: `${count} · nothing to do`, isNothingToDo }

  const state = wrappedUp ? 'stopped at the turn limit' : 'done'

  return { body: [text, ...retryLine], summary: `${count} · ${state}`, isNothingToDo }
}

async function finishBatch(schedule, items, { wrappedUp, gmailWrites }) {
  if (wrappedUp) return { pending: [], failures: [] }

  const unfinished = pendingAfterWrites(items, gmailWritesOf(schedule, gmailWrites))
  const finished = items.filter(item => !unfinished.pending.includes(item))
  await finishItems(
    schedule.id,
    finished.map(item => item.key)
  )
  await settleTemporaryFailures(
    schedule.id,
    unfinished.retryable.map(item => item.key)
  )

  return unfinished
}

async function reportBatch(schedule, { items, notices }, { runAgent, breakpoint, nouns }) {
  const budget = Math.min(ITEM_MAX_CHARS, Math.floor(BATCH_MAX_CHARS / items.length))
  const described = await mapWithConcurrency(items, DESCRIBE_CONCURRENCY, item => withContent(schedule, item, budget))
  const result = await runAgent(buildAgentInput(schedule, described, breakpoint))
  const unfinished = await finishBatch(schedule, items, result)

  const { body, summary, isNothingToDo } = batchOutcome(result, { items, nouns, unfinished })
  const handled = `Handled together: ${items.map(linkTo).join(', ')}.`
  return {
    report: [`**${countLabel(items.length, nouns)}**`, ...body, handled, ...noticeLines(notices)].join('\n\n'),
    summary,
    isNothingToDo,
  }
}

export async function runInputItems(schedule, collected, runAgent) {
  const breakpoint = await cacheBreakpoint({ channel: LLM_CHANNEL_BOTS })
  const options = { runAgent, breakpoint, nouns: SCHEDULE_INPUT_NOUNS[schedule.input.source] }

  if (schedule.input.mode === SCHEDULE_INPUT_ALL) return reportBatch(schedule, collected, options)

  return reportEach(schedule, collected, options)
}

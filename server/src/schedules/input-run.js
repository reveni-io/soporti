import { buildInputItemsPrompt, buildInputTaskPrompt } from '../agent/system-prompt.js'
import {
  LLM_CHANNEL_BOTS,
  SCHEDULE_INPUT_ALL,
  SCHEDULE_INPUT_CUT_MARKER,
  SCHEDULE_INPUT_GMAIL,
  SCHEDULE_INPUT_NOUNS,
} from '../constants.js'
import { findGivenUpKeys, finishItems, settleTemporaryFailures } from '../db/schedule-input-items.js'
import { cacheBreakpoint } from '../llm/model.js'
import { mapWithConcurrency } from '../review/concurrency.js'
import { describeInputItem } from './input-items.js'
import { givenUpNotice, linkTo } from './input-links.js'
import { failedWritesOfOne, failedWriteVerbs, isRetryable, pendingAfterWrites } from './input-writes.js'
import { isNothingToReport } from './unattended-run.js'

const EACH_CONCURRENCY = 3
const DESCRIBE_CONCURRENCY = 3
const ITEM_MAX_CHARS = 30_000
const BATCH_MAX_CHARS = 300_000
const ERROR_MAX_CHARS = 300
const CUT_NOTICE = `\n…${SCHEDULE_INPUT_CUT_MARKER}`
const TURN_LIMIT_ERROR = 'The run hit its turn limit before it finished.'

function fitContent(content, budget) {
  if (content.length <= budget) return content

  return `${content.slice(0, budget)}${CUT_NOTICE}`
}

async function withContent(schedule, item, budget) {
  return { ...item, content: fitContent(await describeInputItem(schedule, item, budget), budget) }
}

function buildAgentInput(schedule, items, { breakpoint, skills }) {
  const { question: instruction, input } = schedule
  const task = buildInputTaskPrompt({ instruction, source: input.source, mode: input.mode, skills })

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

function noticeLines(notices) {
  return notices.map(notice => `_${notice}_`)
}

async function givenUpAmong(schedule, items) {
  const givenUpKeys = await findGivenUpKeys(
    schedule.id,
    items.map(item => item.key)
  )

  return items.filter(item => givenUpKeys.has(item.key))
}

function withGivenUp(notices, { givenUp, source }) {
  return givenUp.length > 0 ? [...notices, givenUpNotice(givenUp, source)] : notices
}

function gmailWritesOf(schedule, gmailWrites) {
  return schedule.input.source === SCHEDULE_INPUT_GMAIL ? gmailWrites : []
}

async function holdBack(schedule, item, { text, failedWrites }) {
  if (isRetryable({ item, failures: failedWrites })) await settleTemporaryFailures(schedule.id, [item.key])

  return { item, text, failedWrites }
}

async function runItem(schedule, item, options) {
  try {
    const described = await withContent(schedule, item, ITEM_MAX_CHARS)
    const { answer, text, wrappedUp, gmailWrites } = await options.runAgent(
      buildAgentInput(schedule, [described], options)
    )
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
  const givenUp = await givenUpAmong(
    schedule,
    results.filter(isFailed).map(result => result.item)
  )

  if (givenUp.length === 0 && results.every(result => result.error)) {
    throw new Error(`No ${options.nouns.one} could be processed. The first error: ${leader.error}`)
  }

  return { results, givenUp }
}

function isFailed(result) {
  return Boolean(result.error || result.failedWrites)
}

function summarizeEach(results, nouns) {
  const failed = results.filter(isFailed).length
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
  const { results, givenUp } = await runEach(schedule, items, options)
  const summary = summarizeEach(results, options.nouns)

  return {
    report: buildEachReport(results, {
      summary,
      notices: withGivenUp(notices, { givenUp, source: schedule.input.source }),
    }),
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

function retryNotice(givenUp, { items, nouns }) {
  if (givenUp.length === items.length) return []
  if (givenUp.length > 0) return [`_The other ${nouns.many} it did not get to are tried again in the next run._`]

  return [`_The ${nouns.many} it did not get to are tried again in the next run._`]
}

function batchOutcome({ answer, text, wrappedUp }, { items, nouns, unfinished, givenUp }) {
  if (unfinished.pending.length > 0) return failedWritesOutcome(text, { items, nouns, ...unfinished })

  const isNothingToDo = isNothingToReport(answer)
  const count = countLabel(items.length, nouns)
  const retryLine = wrappedUp ? retryNotice(givenUp, { items, nouns }) : []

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

async function settleBatch(schedule, items, options) {
  const { runAgent, nouns } = options
  const budget = Math.min(ITEM_MAX_CHARS, Math.floor(BATCH_MAX_CHARS / items.length))
  const described = await mapWithConcurrency(items, DESCRIBE_CONCURRENCY, item => withContent(schedule, item, budget))
  const result = await runAgent(buildAgentInput(schedule, described, options))
  const unfinished = await finishBatch(schedule, items, result)
  const givenUp = await givenUpAmong(schedule, result.wrappedUp ? items : unfinished.pending)

  return { ...batchOutcome(result, { items, nouns, unfinished, givenUp }), givenUp }
}

async function failedBatchOutcome(schedule, items, { err, nouns }) {
  const givenUp = await givenUpAmong(schedule, items)

  if (givenUp.length === 0) throw err

  console.error(`[schedules] Failed to process the items of schedule ${schedule.id}:`, err)
  return {
    body: [`Could not finish: ${err.message.slice(0, ERROR_MAX_CHARS)}`],
    summary: `${countLabel(items.length, nouns)} · failed`,
    isNothingToDo: false,
    givenUp,
  }
}

async function reportBatch(schedule, { items, notices }, options) {
  const { body, summary, isNothingToDo, givenUp } = await settleBatch(schedule, items, options).catch(err => {
    return failedBatchOutcome(schedule, items, { err, nouns: options.nouns })
  })
  const handled = `Handled together: ${items.map(linkTo).join(', ')}.`
  const lines = noticeLines(withGivenUp(notices, { givenUp, source: schedule.input.source }))
  return {
    report: [`**${countLabel(items.length, options.nouns)}**`, ...body, handled, ...lines].join('\n\n'),
    summary,
    isNothingToDo,
  }
}

function reportUnread({ notices, failedReads }, nouns) {
  const summary = `${countLabel(failedReads, nouns)} · could not be read`

  return { report: [`**${summary}**`, ...noticeLines(notices)].join('\n\n'), summary, isNothingToDo: false }
}

export async function runInputItems(schedule, collected, runAgent, { skills = [] } = {}) {
  if (collected.items.length === 0) return reportUnread(collected, SCHEDULE_INPUT_NOUNS[schedule.input.source])

  const breakpoint = await cacheBreakpoint({ channel: LLM_CHANNEL_BOTS })
  const options = { runAgent, breakpoint, skills, nouns: SCHEDULE_INPUT_NOUNS[schedule.input.source] }

  if (schedule.input.mode === SCHEDULE_INPUT_ALL) return reportBatch(schedule, collected, options)

  return reportEach(schedule, collected, options)
}

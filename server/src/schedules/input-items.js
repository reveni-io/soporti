import {
  GMAIL_LOOK_BACK_MS,
  SCHEDULE_DAILY,
  SCHEDULE_EVERY_15_MINUTES,
  SCHEDULE_EVERY_30_MINUTES,
  SCHEDULE_HOURLY,
  SCHEDULE_INPUT_GMAIL,
  SCHEDULE_INPUT_MAX_ITEMS,
  SCHEDULE_INPUT_NOUNS,
  SCHEDULE_INPUT_ZENDESK,
  SCHEDULE_MONTHLY,
  SCHEDULE_ONCE,
  SCHEDULE_WEEKDAYS,
  SCHEDULE_WEEKLY,
  ZENDESK_LOOK_BACK_MS,
} from '../constants.js'
import {
  deferItems,
  findGivenUpKeys,
  findSettledKeys,
  listRetryItems,
  pruneItems,
  retireItems,
  settleTemporaryFailures,
  spendAttempt,
  startItems,
} from '../db/schedule-input-items.js'
import { markInputChecked } from '../db/schedules.js'
import { mapWithConcurrency } from '../review/concurrency.js'
import * as gmailInput from './gmail-input.js'
import { givenUpNotice } from './input-links.js'
import * as zendeskInput from './zendesk-input.js'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const LEDGER_RETENTION_MS = 30 * DAY_MS
const RECHECK_CONCURRENCY = 3
const READ_CONCURRENCY = 3
const FIRST_WINDOW_MS = {
  [SCHEDULE_EVERY_15_MINUTES]: 15 * MINUTE_MS,
  [SCHEDULE_EVERY_30_MINUTES]: 30 * MINUTE_MS,
  [SCHEDULE_HOURLY]: HOUR_MS,
  [SCHEDULE_DAILY]: DAY_MS,
  [SCHEDULE_WEEKDAYS]: DAY_MS,
  [SCHEDULE_WEEKLY]: 7 * DAY_MS,
  [SCHEDULE_MONTHLY]: 31 * DAY_MS,
  [SCHEDULE_ONCE]: DAY_MS,
}
const WINDOW_MARGIN_MS = { [SCHEDULE_INPUT_ZENDESK]: ZENDESK_LOOK_BACK_MS, [SCHEDULE_INPUT_GMAIL]: GMAIL_LOOK_BACK_MS }
const INPUT_SOURCES = { [SCHEDULE_INPUT_ZENDESK]: zendeskInput, [SCHEDULE_INPUT_GMAIL]: gmailInput }

export function inputWindowStart(schedule, now) {
  if (!schedule.inputCheckedAt) return new Date(now.getTime() - FIRST_WINDOW_MS[schedule.frequency])

  return new Date(new Date(schedule.inputCheckedAt).getTime() - WINDOW_MARGIN_MS[schedule.input.source])
}

async function recheckRow(source, schedule, row) {
  try {
    return { row, candidate: await source.recheckCandidate(schedule.userId, row) }
  } catch (err) {
    console.error(`[schedules] Failed to recheck ${row.itemKey} of schedule ${schedule.id}:`, err.message)
    return { row, isFailed: true }
  }
}

async function recheckPending(source, schedule) {
  const rows = await listRetryItems(schedule.id, schedule.input.source)
  const results = await mapWithConcurrency(rows, RECHECK_CONCURRENCY, row => recheckRow(source, schedule, row))
  const isUnchanged = result => result.candidate?.key === result.row.itemKey
  const keysOf = entries => entries.map(result => result.row.itemKey)
  const failed = results.filter(result => result.isFailed)
  const changed = results.filter(result => !result.isFailed && !isUnchanged(result))

  await spendAttempt(schedule.id, keysOf(failed))
  await retireItems(schedule.id, keysOf(changed))

  return {
    candidates: results.filter(isUnchanged).map(result => result.candidate),
    failed: failed.map(result => ({ key: result.row.itemKey, ref: result.row.ref })),
  }
}

async function readCandidate(source, schedule, candidate) {
  try {
    const item = await source.readItem(schedule.userId, candidate, { timezone: schedule.timezone })
    return item ? { item } : { goneKey: candidate.key }
  } catch (err) {
    console.error(`[schedules] Failed to read ${candidate.key} of schedule ${schedule.id}:`, err.message)
    return { failedKey: candidate.key, isTemporary: err.isTemporary === true }
  }
}

function uniqueByKey(candidates) {
  return [...new Map(candidates.map(candidate => [candidate.key, candidate])).values()]
}

function overflowNotice(count, { source, keepsLedger }) {
  const { many } = SCHEDULE_INPUT_NOUNS[source]
  const outcome = keepsLedger ? 'wait for the next run' : 'were left out'

  return `${count} more ${many} ${outcome}: a run handles up to ${SCHEDULE_INPUT_MAX_ITEMS}.`
}

function failedReadsNotice(count, { source, keepsLedger }) {
  const { one, many } = SCHEDULE_INPUT_NOUNS[source]
  const outcome = keepsLedger ? ': the next run tries again' : ''

  return `${count} ${count === 1 ? one : many} could not be read${outcome}.`
}

function buildNotices(found, { overflow, failedReads, givenUp, source, keepsLedger }) {
  const notices = [...found.notices]
  const retried = failedReads - givenUp.length

  if (overflow > 0) notices.push(overflowNotice(overflow, { source, keepsLedger }))
  if (retried > 0) notices.push(failedReadsNotice(retried, { source, keepsLedger }))
  if (givenUp.length > 0) notices.push(givenUpNotice(givenUp, source))

  return notices
}

async function linkRef(source, schedule, ref) {
  try {
    return await source.linkRef(schedule.userId, ref)
  } catch (err) {
    console.error(`[schedules] Failed to link ${ref} of schedule ${schedule.id}:`, err.message)
    return null
  }
}

async function linkCandidate(source, schedule, candidate) {
  const { one } = SCHEDULE_INPUT_NOUNS[schedule.input.source]

  return { label: `${one} ${candidate.ref}`, url: await linkRef(source, schedule, candidate.ref) }
}

async function collectUnread(source, schedule, { chosen, reads, recheckFailed, keepsLedger }) {
  const failedKeys = new Set(reads.filter(read => read.failedKey).map(read => read.failedKey))
  const unread = chosen.filter(candidate => failedKeys.has(candidate.key))
  const chosenKeys = new Set(chosen.map(candidate => candidate.key))
  const unchecked = recheckFailed.filter(candidate => !chosenKeys.has(candidate.key))

  if (!keepsLedger) return { failedReads: unread.length, givenUp: [] }

  const givenUpKeys = await findGivenUpKeys(
    schedule.id,
    [...unread, ...unchecked].map(candidate => candidate.key)
  )
  const isGivenUp = candidate => givenUpKeys.has(candidate.key)
  const givenUp = [...unread, ...unchecked].filter(isGivenUp)

  return {
    failedReads: unread.length + unchecked.filter(isGivenUp).length,
    givenUp: await Promise.all(givenUp.map(candidate => linkCandidate(source, schedule, candidate))),
  }
}

export function hasInputToReport(collected) {
  return collected.items.length > 0 || collected.failedReads > 0
}

function checkedAt(found, { now, previous }) {
  if (!found.uncheckedSince) return now

  const unchecked = Math.min(now.getTime(), found.uncheckedSince.getTime())

  return new Date(previous ? Math.max(unchecked, new Date(previous).getTime()) : unchecked)
}

async function pickFresh(schedule, candidatesFound) {
  const candidates = uniqueByKey(candidatesFound)
  const settled = await findSettledKeys(
    schedule.id,
    candidates.map(candidate => candidate.key)
  )

  return candidates.filter(candidate => !settled.has(candidate.key))
}

async function recordProgress(schedule, { found, reads, now }) {
  const goneKeys = reads.filter(read => read.goneKey).map(read => read.goneKey)
  const busyKeys = reads.filter(read => read.isTemporary).map(read => read.failedKey)

  await retireItems(schedule.id, goneKeys)
  await settleTemporaryFailures(schedule.id, busyKeys, now)
  await markInputChecked(schedule.id, checkedAt(found, { now, previous: schedule.inputCheckedAt }))
  await pruneItems(schedule.id, new Date(now.getTime() - LEDGER_RETENTION_MS))
}

async function startChosen(schedule, { chosen, overflow }) {
  await deferItems(schedule.id, schedule.input.source, overflow)

  return startItems(schedule.id, schedule.input.source, chosen)
}

function markRetry(item, retriedKeys) {
  return retriedKeys.includes(item.key) ? { ...item, isRetry: true } : item
}

export async function collectInputItems(schedule, now = new Date()) {
  const { source: sourceId } = schedule.input
  const source = INPUT_SOURCES[sourceId]
  const keepsLedger = schedule.frequency !== SCHEDULE_ONCE
  const since = inputWindowStart(schedule, now)

  const [found, rechecked] = await Promise.all([
    source.findCandidates(schedule.userId, schedule.input, { since, timezone: schedule.timezone }),
    recheckPending(source, schedule),
  ])
  const fresh = await pickFresh(schedule, [...rechecked.candidates, ...found.candidates])
  const chosen = fresh.slice(0, SCHEDULE_INPUT_MAX_ITEMS)
  const overflow = fresh.slice(SCHEDULE_INPUT_MAX_ITEMS)
  const retriedKeys = keepsLedger ? await startChosen(schedule, { chosen, overflow }) : []

  const reads = await mapWithConcurrency(chosen, READ_CONCURRENCY, candidate => {
    return readCandidate(source, schedule, candidate)
  })

  if (keepsLedger) await recordProgress(schedule, { found, reads, now })

  const recheckFailed = rechecked.failed
  const { failedReads, givenUp } = await collectUnread(source, schedule, { chosen, reads, recheckFailed, keepsLedger })
  const notices = buildNotices(found, {
    overflow: overflow.length,
    failedReads,
    givenUp,
    source: sourceId,
    keepsLedger,
  })

  return {
    items: reads.filter(read => read.item).map(read => markRetry(read.item, retriedKeys)),
    notices,
    failedReads,
  }
}

export function describeInputItem(schedule, item, budget) {
  return INPUT_SOURCES[schedule.input.source].describeItem(item, {
    userId: schedule.userId,
    settings: schedule.input,
    budget,
  })
}

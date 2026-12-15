import {
  SCHEDULE_DAILY,
  SCHEDULE_HOURLY,
  SCHEDULE_INPUT_GMAIL,
  SCHEDULE_INPUT_MAX_ITEMS,
  SCHEDULE_INPUT_NOUNS,
  SCHEDULE_INPUT_ZENDESK,
  SCHEDULE_MONTHLY,
  SCHEDULE_ONCE,
  SCHEDULE_WEEKDAYS,
  SCHEDULE_WEEKLY,
} from '../constants.js'
import {
  deferItems,
  findSettledKeys,
  listRetryItems,
  pruneItems,
  retireItems,
  startItems,
} from '../db/schedule-input-items.js'
import { markInputChecked } from '../db/schedules.js'
import { mapWithConcurrency } from '../review/concurrency.js'
import * as gmailInput from './gmail-input.js'
import * as zendeskInput from './zendesk-input.js'

const HOUR_MS = 60 * 60_000
const DAY_MS = 24 * HOUR_MS
const WINDOW_MARGIN_MS = 10 * 60_000
const LEDGER_RETENTION_MS = 30 * DAY_MS
const RECHECK_CONCURRENCY = 3
const FIRST_WINDOW_MS = {
  [SCHEDULE_HOURLY]: HOUR_MS,
  [SCHEDULE_DAILY]: DAY_MS,
  [SCHEDULE_WEEKDAYS]: DAY_MS,
  [SCHEDULE_WEEKLY]: 7 * DAY_MS,
  [SCHEDULE_MONTHLY]: 31 * DAY_MS,
  [SCHEDULE_ONCE]: DAY_MS,
}
const INPUT_SOURCES = { [SCHEDULE_INPUT_ZENDESK]: zendeskInput, [SCHEDULE_INPUT_GMAIL]: gmailInput }

export function inputWindowStart(schedule, now) {
  if (schedule.inputCheckedAt) return new Date(new Date(schedule.inputCheckedAt).getTime() - WINDOW_MARGIN_MS)

  return new Date(now.getTime() - FIRST_WINDOW_MS[schedule.frequency])
}

async function recheckOrSkip(source, schedule, row) {
  try {
    return await source.recheckItem(schedule.userId, row, { timezone: schedule.timezone })
  } catch (err) {
    console.error(`[schedules] Failed to recheck ${row.itemKey} of schedule ${schedule.id}:`, err.message)
    return null
  }
}

async function recheckPending(source, schedule) {
  const rows = await listRetryItems(schedule.id, schedule.input.source)
  const items = await mapWithConcurrency(rows, RECHECK_CONCURRENCY, row => recheckOrSkip(source, schedule, row))
  const isUnchanged = (item, index) => item?.key === rows[index].itemKey

  await retireItems(
    schedule.id,
    rows.filter((row, index) => !isUnchanged(items[index], index)).map(row => row.itemKey)
  )

  return items.filter(isUnchanged)
}

function uniqueByKey(items) {
  return [...new Map(items.map(item => [item.key, item])).values()]
}

function deferredNotice(count, source) {
  const { many } = SCHEDULE_INPUT_NOUNS[source]

  return `${count} more ${many} wait for the next run: a run handles up to ${SCHEDULE_INPUT_MAX_ITEMS}.`
}

export async function collectInputItems(schedule, now = new Date()) {
  const { source: sourceId } = schedule.input
  const source = INPUT_SOURCES[sourceId]
  const since = inputWindowStart(schedule, now)

  const [retried, found] = await Promise.all([
    recheckPending(source, schedule),
    source.findItems(schedule.userId, schedule.input, { since, timezone: schedule.timezone }),
  ])
  const candidates = uniqueByKey([...retried, ...found.items])
  const settled = await findSettledKeys(
    schedule.id,
    candidates.map(item => item.key)
  )
  const fresh = candidates.filter(item => !settled.has(item.key))
  const items = fresh.slice(0, SCHEDULE_INPUT_MAX_ITEMS)
  const deferred = fresh.slice(SCHEDULE_INPUT_MAX_ITEMS)

  await deferItems(schedule.id, sourceId, deferred)
  await startItems(schedule.id, sourceId, items)
  await markInputChecked(schedule.id, now)
  await pruneItems(schedule.id, new Date(now.getTime() - LEDGER_RETENTION_MS))

  const notices = deferred.length > 0 ? [...found.notices, deferredNotice(deferred.length, sourceId)] : found.notices
  return { items, notices }
}

export function describeInputItem(schedule, item) {
  return INPUT_SOURCES[schedule.input.source].describeItem(item, {
    userId: schedule.userId,
    settings: schedule.input,
  })
}

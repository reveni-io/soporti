import { GMAIL_WRITE_ARCHIVE, GMAIL_WRITE_LABEL, GMAIL_WRITE_SEND } from '../constants.js'

const IN_FLIGHT = new WeakMap()
const RESTORING = new WeakMap()
const ADDED_MARK = '+'
const REMOVED_MARK = '-'

function runSet(sets, writes) {
  if (!sets.has(writes)) sets.set(writes, new Set())

  return sets.get(writes)
}

function failedWrite(action, threadId, failure) {
  return { action, threadId, ok: false, isTemporary: failure?.isTemporary === true }
}

async function logGmailWrite(writes, { action, threadId }, write) {
  try {
    const result = await write()

    writes.push({ action, threadId: threadId ?? result.threadId ?? null, ok: true })

    return result
  } catch (err) {
    writes.push(failedWrite(action, threadId, err))
    throw err
  }
}

function holdInFlight(writes, running) {
  const inFlight = runSet(IN_FLIGHT, writes)
  const settle = () => inFlight.delete(running)

  inFlight.add(running)
  running.then(settle, settle)

  return running
}

export function trackGmailWrite(writes, target, write) {
  return holdInFlight(writes, logGmailWrite(writes, target, write))
}

export async function waitForGmailWrites(writes) {
  await Promise.allSettled(runSet(IN_FLIGHT, writes))
}

function labelChanges({ add = [], remove = [] }) {
  return [...add.map(name => `${ADDED_MARK}${name}`), ...remove.map(name => `${REMOVED_MARK}${name}`)]
}

function labelOutcome(thread, { action, changes }) {
  if (thread.error) return { ...failedWrite(action, thread.threadId, thread), changes }

  return { action, threadId: thread.threadId, ok: true, changes }
}

async function logGmailLabels(writes, { threadIds, add, remove, action = GMAIL_WRITE_LABEL }, label) {
  const changes = labelChanges({ add, remove })

  try {
    const result = await label()

    writes.push(...result.threads.map(thread => labelOutcome(thread, { action, changes })))

    return result
  } catch (err) {
    writes.push(...threadIds.map(threadId => ({ ...failedWrite(action, threadId, err), changes })))
    throw err
  }
}

export function trackGmailLabels(writes, target, label) {
  return holdInFlight(writes, logGmailLabels(writes, target, label))
}

export function recordUntriedGmailWrite(writes, action) {
  writes.push({ ...failedWrite(action, null, null), isUntried: true })
}

function coversChanges(later, failure) {
  return (failure.changes ?? []).every(change => later.changes?.includes(change))
}

function settles(later, failure) {
  if (!later.ok || later.action !== failure.action) return false

  return failure.threadId !== null && later.threadId === failure.threadId && coversChanges(later, failure)
}

export function unresolvedGmailWrites(writes) {
  return writes.filter((write, index) => {
    return !write.ok && !writes.slice(index + 1).some(later => settles(later, write))
  })
}

function wentThrough(writes, { action, threadId }) {
  return writes.some(write => write.ok && write.action === action && write.threadId === threadId)
}

export function holdsBackThread(writes, failure, threadId) {
  if (failure.threadId !== null) return failure.threadId === threadId

  return !wentThrough(writes, { action: failure.action, threadId })
}

export function threadsWithUnsentReply(writes, threadIds) {
  const failedSends = unresolvedGmailWrites(writes).filter(failure => failure.action === GMAIL_WRITE_SEND)

  return threadIds.filter(threadId => failedSends.some(failure => holdsBackThread(writes, failure, threadId)))
}

function isArchived(write) {
  return write.ok && write.action === GMAIL_WRITE_ARCHIVE
}

function removedFlags(writes, threadId) {
  const removed = new Set()
  const changes = writes
    .filter(write => isArchived(write) && write.threadId === threadId)
    .flatMap(write => write.changes)

  for (const change of changes) {
    const flag = change.slice(1)

    if (change.startsWith(REMOVED_MARK)) removed.add(flag)
    if (change.startsWith(ADDED_MARK)) removed.delete(flag)
  }

  return [...removed]
}

function threadsWithFailedReply(writes) {
  const failedSends = unresolvedGmailWrites(writes).filter(failure => failure.action === GMAIL_WRITE_SEND)

  return [...new Set(failedSends.map(failure => failure.threadId).filter(threadId => threadId !== null))]
}

export function claimUnansweredArchives(writes) {
  const restoring = runSet(RESTORING, writes)
  const claimed = threadsWithFailedReply(writes)
    .filter(threadId => !restoring.has(threadId))
    .map(threadId => ({ threadId, flags: removedFlags(writes, threadId) }))
    .filter(restore => restore.flags.length > 0)

  for (const restore of claimed) restoring.add(restore.threadId)

  return claimed
}

export function releaseArchiveClaim(writes, threadId) {
  runSet(RESTORING, writes).delete(threadId)
}

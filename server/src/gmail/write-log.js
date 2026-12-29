import { GMAIL_WRITE_LABEL, GMAIL_WRITE_SEND } from '../constants.js'

function failedWrite(action, threadId, failure) {
  return { action, threadId, ok: false, isTemporary: failure?.isTemporary === true }
}

export async function trackGmailWrite(writes, { action, threadId }, write) {
  try {
    const result = await write()

    writes.push({ action, threadId: threadId ?? result.threadId ?? null, ok: true })

    return result
  } catch (err) {
    writes.push(failedWrite(action, threadId, err))
    throw err
  }
}

function labelChanges({ add = [], remove = [] }) {
  return [...add.map(name => `+${name}`), ...remove.map(name => `-${name}`)]
}

function labelOutcome(thread, { action, changes }) {
  if (thread.error) return { ...failedWrite(action, thread.threadId, thread), changes }

  return { action, threadId: thread.threadId, ok: true, changes }
}

export async function trackGmailLabels(writes, { threadIds, add, remove, action = GMAIL_WRITE_LABEL }, label) {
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

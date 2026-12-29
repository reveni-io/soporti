import { GMAIL_WRITE_LABEL } from '../constants.js'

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

function labelOutcome(thread, changes) {
  if (thread.error) return { ...failedWrite(GMAIL_WRITE_LABEL, thread.threadId, thread), changes }

  return { action: GMAIL_WRITE_LABEL, threadId: thread.threadId, ok: true, changes }
}

export async function trackGmailLabels(writes, { threadIds, add, remove }, label) {
  const changes = labelChanges({ add, remove })

  try {
    const result = await label()

    writes.push(...result.threads.map(thread => labelOutcome(thread, changes)))

    return result
  } catch (err) {
    writes.push(...threadIds.map(threadId => ({ ...failedWrite(GMAIL_WRITE_LABEL, threadId, err), changes })))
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

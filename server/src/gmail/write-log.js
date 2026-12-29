import { GMAIL_WRITE_LABEL } from '../constants.js'

export async function trackGmailWrite(writes, { action, threadId }, write) {
  try {
    const result = await write()
    writes.push({ action, threadId: threadId ?? result.threadId ?? null, ok: true })

    return result
  } catch (err) {
    writes.push({ action, threadId, ok: false })
    throw err
  }
}

function labelChanges({ add = [], remove = [] }) {
  return [...add.map(name => `+${name}`), ...remove.map(name => `-${name}`)]
}

export async function trackGmailLabels(writes, { threadIds, add, remove }, label) {
  const changes = labelChanges({ add, remove })

  try {
    const result = await label()
    for (const thread of result.threads) {
      writes.push({ action: GMAIL_WRITE_LABEL, threadId: thread.threadId, ok: !thread.error, changes })
    }

    return result
  } catch (err) {
    for (const threadId of threadIds) writes.push({ action: GMAIL_WRITE_LABEL, threadId, ok: false, changes })
    throw err
  }
}

export function recordUntriedGmailWrite(writes, action) {
  writes.push({ action, threadId: null, ok: false })
}

function coversChanges(later, failure) {
  return (failure.changes ?? []).every(change => later.changes?.includes(change))
}

function settles(later, failure) {
  const isSameTarget =
    later.action === failure.action && failure.threadId !== null && later.threadId === failure.threadId

  return later.ok && isSameTarget && coversChanges(later, failure)
}

export function unresolvedGmailWrites(writes) {
  return writes.filter((write, index) => {
    return !write.ok && !writes.slice(index + 1).some(later => settles(later, write))
  })
}

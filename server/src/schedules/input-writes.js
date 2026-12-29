import { GMAIL_WRITE_DRAFT, GMAIL_WRITE_LABEL, GMAIL_WRITE_SEND } from '../constants.js'
import { unresolvedGmailWrites } from '../gmail/write-log.js'

const WRITE_VERBS = {
  [GMAIL_WRITE_SEND]: 'send an email',
  [GMAIL_WRITE_DRAFT]: 'save a draft',
  [GMAIL_WRITE_LABEL]: 'label a thread',
}

function aimedAt(write, threadId) {
  return write.ok || write.threadId !== null ? write : { ...write, threadId }
}

export function failedWritesOn(item, writes) {
  return unresolvedGmailWrites(writes.map(write => aimedAt(write, item.ref)))
}

function wentThrough(writes, { action, threadId }) {
  return writes.some(write => write.ok && write.action === action && write.threadId === threadId)
}

function isLeftPending(item, { writes, failures, threadIds }) {
  return failures.some(failure => {
    if (threadIds.has(failure.threadId)) return failure.threadId === item.ref

    return !wentThrough(writes, { action: failure.action, threadId: item.ref })
  })
}

export function pendingAfterWrites(items, writes) {
  const failures = unresolvedGmailWrites(writes)
  const threadIds = new Set(items.map(item => item.ref))

  return { pending: items.filter(item => isLeftPending(item, { writes, failures, threadIds })), failures }
}

export function failedWriteVerbs(failures) {
  return [...new Set(failures.map(failure => WRITE_VERBS[failure.action]))]
}

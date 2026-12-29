import { GMAIL_WRITE_DRAFT, GMAIL_WRITE_LABEL, GMAIL_WRITE_SEND } from '../constants.js'
import { unresolvedGmailWrites } from '../gmail/write-log.js'

const WRITE_VERBS = {
  [GMAIL_WRITE_SEND]: 'send an email',
  [GMAIL_WRITE_DRAFT]: 'save a draft',
  [GMAIL_WRITE_LABEL]: 'label a thread',
}

function isRetriedLater(writes, untried) {
  return writes.slice(writes.indexOf(untried) + 1).some(write => write.ok && write.action === untried.action)
}

export function failedWritesOfOne(writes) {
  return unresolvedGmailWrites(writes).filter(failure => !failure.isUntried || !isRetriedLater(writes, failure))
}

function wentThrough(writes, { action, threadId }) {
  return writes.some(write => write.ok && write.action === action && write.threadId === threadId)
}

function holdsBack(item, failure, writes) {
  if (failure.threadId !== null) return failure.threadId === item.ref

  return !wentThrough(writes, { action: failure.action, threadId: item.ref })
}

export function isTemporaryOnly(failures) {
  return failures.every(failure => failure.isTemporary)
}

function isRetryable({ item, failures }) {
  return isTemporaryOnly(failures) && failures.every(failure => failure.threadId === item.ref)
}

export function pendingAfterWrites(items, writes) {
  const unresolved = unresolvedGmailWrites(writes)
  const pending = items
    .map(item => ({ item, failures: unresolved.filter(failure => holdsBack(item, failure, writes)) }))
    .filter(entry => entry.failures.length > 0)

  return {
    pending: pending.map(entry => entry.item),
    retryable: pending.filter(isRetryable).map(entry => entry.item),
    failures: unresolved.filter(failure => pending.some(entry => entry.failures.includes(failure))),
  }
}

export function failedWriteVerbs(failures) {
  return [...new Set(failures.map(failure => WRITE_VERBS[failure.action]))]
}

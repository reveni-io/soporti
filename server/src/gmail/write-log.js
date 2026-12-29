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

export async function trackGmailLabels(writes, threadIds, label) {
  try {
    const result = await label()
    for (const thread of result.threads) {
      writes.push({ action: GMAIL_WRITE_LABEL, threadId: thread.threadId, ok: !thread.error })
    }

    return result
  } catch (err) {
    for (const threadId of threadIds) writes.push({ action: GMAIL_WRITE_LABEL, threadId, ok: false })
    throw err
  }
}

export function recordUntriedGmailWrite(writes, action) {
  writes.push({ action, threadId: null, ok: false })
}

function settles(later, failure) {
  return later.ok && later.action === failure.action && failure.threadId !== null && later.threadId === failure.threadId
}

export function unresolvedGmailWrites(writes) {
  return writes.filter((write, index) => {
    return !write.ok && !writes.slice(index + 1).some(later => settles(later, write))
  })
}

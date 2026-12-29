export const GMAIL_WRITE_SEND = 'send'
export const GMAIL_WRITE_DRAFT = 'draft'
export const GMAIL_WRITE_LABEL = 'label'

export async function trackGmailWrite(writes, { action, threadId }, write) {
  try {
    const result = await write()
    writes.push({ action, threadId, ok: true })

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

export function unresolvedGmailWrites(writes) {
  const latest = new Map(writes.map(write => [`${write.action}:${write.threadId}`, write]))

  return [...latest.values()].filter(write => !write.ok)
}

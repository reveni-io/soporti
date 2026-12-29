import { describe, expect, it } from 'vitest'
import { recordUntriedGmailWrite, trackGmailLabels, trackGmailWrite, unresolvedGmailWrites } from './write-log.js'

describe('trackGmailWrite', () => {
  it('logs a write that went through and returns what it returned', async () => {
    const writes = []

    const result = await trackGmailWrite(writes, { action: 'send', threadId: 't1' }, async () => ({ sent: true }))

    expect(result).toEqual({ sent: true })
    expect(writes).toEqual([{ action: 'send', threadId: 't1', ok: true }])
  })

  it('logs a write that names no thread under the thread Gmail put it in', async () => {
    const writes = []

    await trackGmailWrite(writes, { action: 'send', threadId: null }, async () => ({ threadId: 't7', sent: true }))

    expect(writes).toEqual([{ action: 'send', threadId: 't7', ok: true }])
  })

  it('logs a write that failed and lets the error reach the model', async () => {
    const writes = []

    await expect(
      trackGmailWrite(writes, { action: 'draft', threadId: null }, async () => {
        throw new Error('A new email needs a subject.')
      })
    ).rejects.toThrow('A new email needs a subject.')

    expect(writes).toEqual([{ action: 'draft', threadId: null, ok: false, isTemporary: false }])
  })

  it('logs whether the failure is worth trying again later', async () => {
    const writes = []
    const busy = Object.assign(new Error('Gmail is rate-limiting requests. Try again shortly.'), { isTemporary: true })

    await expect(
      trackGmailWrite(writes, { action: 'send', threadId: 't1' }, async () => {
        throw busy
      })
    ).rejects.toBe(busy)

    expect(writes).toEqual([{ action: 'send', threadId: 't1', ok: false, isTemporary: true }])
  })
})

describe('trackGmailLabels', () => {
  it('logs each thread of a successful answer by its own outcome', async () => {
    const writes = []
    const answer = {
      added: ['Customs'],
      removed: [],
      threads: [
        { threadId: 't1' },
        { threadId: 't2', error: '404' },
        { threadId: 't3', error: '503', isTemporary: true },
      ],
    }

    const change = { threadIds: ['t1', 't2', 't3'], add: ['Customs'], remove: ['Pending'] }

    const result = await trackGmailLabels(writes, change, async () => answer)

    expect(result).toBe(answer)
    expect(writes).toEqual([
      { action: 'label', threadId: 't1', ok: true, changes: ['+Customs', '-Pending'] },
      { action: 'label', threadId: 't2', ok: false, isTemporary: false, changes: ['+Customs', '-Pending'] },
      { action: 'label', threadId: 't3', ok: false, isTemporary: true, changes: ['+Customs', '-Pending'] },
    ])
  })

  it('logs every thread it was given as failed when the whole call fails', async () => {
    const writes = []

    await expect(
      trackGmailLabels(writes, { threadIds: ['t1', 't2'], add: ['Custom'] }, async () => {
        throw new Error('No label named "Custom" in this Gmail.')
      })
    ).rejects.toThrow('No label named "Custom"')

    expect(writes).toEqual([
      { action: 'label', threadId: 't1', ok: false, isTemporary: false, changes: ['+Custom'] },
      { action: 'label', threadId: 't2', ok: false, isTemporary: false, changes: ['+Custom'] },
    ])
  })
})

describe('recordUntriedGmailWrite', () => {
  it('logs a write that never ran as failed, without a thread', () => {
    const writes = []

    recordUntriedGmailWrite(writes, 'label')

    expect(writes).toEqual([{ action: 'label', threadId: null, ok: false, isUntried: true, isTemporary: false }])
  })
})

describe('unresolvedGmailWrites', () => {
  it('is empty when nothing failed', () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'label', threadId: 't1', ok: true },
    ]

    expect(unresolvedGmailWrites(writes)).toEqual([])
  })

  it('forgets a failure once the same action went through later on the same thread', () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: false },
      { action: 'send', threadId: 't1', ok: true },
    ]

    expect(unresolvedGmailWrites(writes)).toEqual([])
  })

  it('settles a failed label only with a later label on the thread that makes every change it asked for', () => {
    const writes = [
      { action: 'label', threadId: 't1', ok: false, changes: ['+Customs', '-Pending'] },
      { action: 'label', threadId: 't1', ok: true, changes: ['-Pending'] },
      { action: 'label', threadId: 't2', ok: false, changes: ['+Customs'] },
      { action: 'label', threadId: 't2', ok: true, changes: ['+Customs', '-Pending'] },
    ]

    expect(unresolvedGmailWrites(writes)).toEqual([
      { action: 'label', threadId: 't1', ok: false, changes: ['+Customs', '-Pending'] },
    ])
  })

  it('keeps a failed send when only a draft or a send on another thread went through after it', () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: false },
      { action: 'draft', threadId: 't1', ok: true },
      { action: 'send', threadId: 't2', ok: true },
    ]

    expect(unresolvedGmailWrites(writes)).toEqual([{ action: 'send', threadId: 't1', ok: false }])
  })

  it('keeps a failure that came after a write of the same action that went through', () => {
    const writes = [
      { action: 'label', threadId: 't1', ok: true },
      { action: 'label', threadId: 't1', ok: false },
    ]

    expect(unresolvedGmailWrites(writes)).toEqual([{ action: 'label', threadId: 't1', ok: false }])
  })

  it('never settles a failure that names no thread, since no later write can be tied to it', () => {
    const writes = [
      { action: 'send', threadId: null, ok: false },
      { action: 'send', threadId: 't1', ok: true },
      { action: 'label', threadId: null, ok: false },
      { action: 'label', threadId: null, ok: true },
    ]

    expect(unresolvedGmailWrites(writes)).toEqual([
      { action: 'send', threadId: null, ok: false },
      { action: 'label', threadId: null, ok: false },
    ])
  })
})

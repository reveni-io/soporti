import { describe, expect, it } from 'vitest'
import { failedWritesOfOne, failedWriteVerbs, isRetryable, pendingAfterWrites } from './input-writes.js'

function email(threadId) {
  return { key: `gmail:${threadId}:m-${threadId}`, ref: threadId }
}

describe('failedWritesOfOne', () => {
  it('settles a call that never ran with a later one of the same action, which is the retry the model sent', () => {
    const writes = [
      { action: 'label', threadId: null, ok: false, isUntried: true },
      { action: 'label', threadId: 't1', ok: true, changes: ['+Customs'] },
      { action: 'send', threadId: null, ok: false, isUntried: true },
      { action: 'draft', threadId: 't1', ok: true },
    ]

    expect(failedWritesOfOne(writes)).toEqual([{ action: 'send', threadId: null, ok: false, isUntried: true }])
  })

  it('keeps every other failure of the run, on any thread or on none', () => {
    const writes = [
      { action: 'send', threadId: null, ok: false },
      { action: 'send', threadId: 't1', ok: true },
      { action: 'label', threadId: 't9', ok: false },
    ]

    expect(failedWritesOfOne(writes)).toEqual([
      { action: 'send', threadId: null, ok: false },
      { action: 'label', threadId: 't9', ok: false },
    ])
  })
})

describe('pendingAfterWrites', () => {
  it('leaves nothing pending when no write failed', () => {
    const items = [email('t1'), email('t2')]

    expect(pendingAfterWrites(items, [{ action: 'label', threadId: 't1', ok: true }])).toEqual({
      pending: [],
      retryable: [],
      failures: [],
    })
  })

  it('leaves pending the thread a failed write named and nothing else', () => {
    const items = [email('t1'), email('t2')]
    const writes = [
      { action: 'send', threadId: 't2', ok: false },
      { action: 'send', threadId: 't1', ok: false },
      { action: 'send', threadId: 't1', ok: true },
    ]

    expect(pendingAfterWrites(items, writes)).toEqual({
      pending: [email('t2')],
      retryable: [],
      failures: [{ action: 'send', threadId: 't2', ok: false }],
    })
  })

  it('rules out only the threads where the same action went through when a failure names no thread', () => {
    const items = [email('t1'), email('t2'), email('t3')]
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'label', threadId: 't2', ok: true },
      { action: 'send', threadId: null, ok: false },
    ]

    expect(pendingAfterWrites(items, writes).pending).toEqual([email('t2'), email('t3')])
  })

  it('keeps pending an email a call that never ran may have been for, even after a send on another thread', () => {
    const items = [email('t1'), email('t2')]
    const writes = [
      { action: 'send', threadId: null, ok: false, isUntried: true },
      { action: 'send', threadId: 't2', ok: true },
    ]

    expect(pendingAfterWrites(items, writes).pending).toEqual([email('t1')])
  })

  it('returns only the failures that hold back an email, so the report names the right cause', () => {
    const items = [email('t1'), email('t2')]
    const writes = [
      { action: 'send', threadId: 't1', ok: false },
      { action: 'send', threadId: 't2', ok: true },
      { action: 'label', threadId: 't9', ok: false },
    ]

    expect(pendingAfterWrites(items, writes)).toEqual({
      pending: [email('t1')],
      retryable: [],
      failures: [{ action: 'send', threadId: 't1', ok: false }],
    })
  })

  it('leaves pending an email whose archive failed in Gmail, even after its reply went out', () => {
    const items = [email('t1'), email('t2')]
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'archive', threadId: 't1', ok: false, isTemporary: false, changes: ['-archive'] },
      { action: 'send', threadId: 't2', ok: true },
      { action: 'archive', threadId: 't2', ok: true, changes: ['-archive'] },
    ]

    expect(pendingAfterWrites(items, writes)).toEqual({
      pending: [email('t1')],
      retryable: [],
      failures: [{ action: 'archive', threadId: 't1', ok: false, isTemporary: false, changes: ['-archive'] }],
    })
  })

  it('leaves no email pending when the only failed write was on a thread outside the run', () => {
    const items = [email('t1'), email('t2')]
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'send', threadId: 't2', ok: true },
      { action: 'label', threadId: 't9', ok: false },
    ]

    expect(pendingAfterWrites(items, writes).pending).toEqual([])
  })
})

describe('pendingAfterWrites with temporary failures', () => {
  it('can retry a thread without spending an attempt only when every failure that keeps it pending was temporary', () => {
    const items = [email('t1'), email('t2'), email('t3')]
    const writes = [
      { action: 'send', threadId: 't1', ok: false, isTemporary: true },
      { action: 'send', threadId: 't2', ok: false, isTemporary: true },
      { action: 'label', threadId: null, ok: false, isTemporary: false },
      { action: 'label', threadId: 't1', ok: true },
    ]

    const { pending, retryable } = pendingAfterWrites(items, writes)

    expect(pending).toEqual([email('t1'), email('t2'), email('t3')])
    expect(retryable).toEqual([email('t1')])
  })

  it('spends the attempt of a thread kept pending only by a temporary failure that names no thread', () => {
    const items = [email('t1'), email('t2')]
    const writes = [
      { action: 'send', threadId: null, ok: false, isTemporary: true },
      { action: 'send', threadId: 't1', ok: true },
    ]

    expect(pendingAfterWrites(items, writes)).toEqual({
      pending: [email('t2')],
      retryable: [],
      failures: [{ action: 'send', threadId: null, ok: false, isTemporary: true }],
    })
  })
})

describe('isRetryable', () => {
  it('is true only when every failure is temporary and on the email own thread', () => {
    const item = email('t1')

    expect(isRetryable({ item, failures: [{ threadId: 't1', isTemporary: true }] })).toBe(true)
    expect(
      isRetryable({
        item,
        failures: [
          { threadId: 't1', isTemporary: true },
          { threadId: 't1', isTemporary: false },
        ],
      })
    ).toBe(false)
    expect(isRetryable({ item, failures: [{ threadId: null, isTemporary: true }] })).toBe(false)
  })
})

describe('failedWriteVerbs', () => {
  it('names each action that failed once, in the order it failed', () => {
    const failures = [
      { action: 'label', threadId: 't1', ok: false },
      { action: 'send', threadId: 't2', ok: false },
      { action: 'label', threadId: 't3', ok: false },
      { action: 'draft', threadId: null, ok: false },
      { action: 'archive', threadId: 't4', ok: false },
    ]

    expect(failedWriteVerbs(failures)).toEqual([
      'label a thread',
      'send an email',
      'save a draft',
      'archive a thread or mark it as read',
    ])
  })
})

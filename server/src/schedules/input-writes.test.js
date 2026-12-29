import { describe, expect, it } from 'vitest'
import { failedWritesOn, failedWriteVerbs, pendingAfterWrites } from './input-writes.js'

function email(threadId) {
  return { key: `gmail:${threadId}:m-${threadId}`, ref: threadId }
}

describe('failedWritesOn', () => {
  it('is empty when every write on the email went through', () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'label', threadId: 't1', ok: true },
    ]

    expect(failedWritesOn(email('t1'), writes)).toEqual([])
  })

  it('takes a write that names no thread as one on the email, so a later send there settles it', () => {
    const writes = [
      { action: 'send', threadId: null, ok: false },
      { action: 'send', threadId: 't1', ok: true },
    ]

    expect(failedWritesOn(email('t1'), writes)).toEqual([])
  })

  it('does not settle that failure with a later write that names no thread either', () => {
    const writes = [
      { action: 'send', threadId: null, ok: false },
      { action: 'send', threadId: null, ok: true },
    ]

    expect(failedWritesOn(email('t1'), writes)).toEqual([{ action: 'send', threadId: 't1', ok: false }])
  })

  it('keeps a failure on another thread, which also belongs to the email in progress', () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'label', threadId: 't9', ok: false },
    ]

    expect(failedWritesOn(email('t1'), writes)).toEqual([{ action: 'label', threadId: 't9', ok: false }])
  })
})

describe('pendingAfterWrites', () => {
  it('leaves nothing pending when no write failed', () => {
    const items = [email('t1'), email('t2')]

    expect(pendingAfterWrites(items, [{ action: 'label', threadId: 't1', ok: true }])).toEqual({
      pending: [],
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

describe('failedWriteVerbs', () => {
  it('names each action that failed once, in the order it failed', () => {
    const failures = [
      { action: 'label', threadId: 't1', ok: false },
      { action: 'send', threadId: 't2', ok: false },
      { action: 'label', threadId: 't3', ok: false },
      { action: 'draft', threadId: null, ok: false },
    ]

    expect(failedWriteVerbs(failures)).toEqual(['label a thread', 'send an email', 'save a draft'])
  })
})

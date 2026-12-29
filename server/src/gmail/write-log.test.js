import { describe, expect, it } from 'vitest'
import {
  holdsBackThread,
  recordUntriedGmailWrite,
  threadsWithUnsentReply,
  trackGmailLabels,
  trackGmailWrite,
  unresolvedGmailWrites,
  waitForGmailWrites,
  claimUnansweredArchives,
  releaseArchiveClaim,
} from './write-log.js'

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

  it('logs the threads under the action it is given, so an archive is not taken for a label', async () => {
    const writes = []
    const answer = { threads: [{ threadId: 't1' }, { threadId: 't2', error: '503', isTemporary: true }] }

    await trackGmailLabels(writes, { threadIds: ['t1', 't2'], remove: ['archive'], action: 'archive' }, async () => {
      return answer
    })

    expect(writes).toEqual([
      { action: 'archive', threadId: 't1', ok: true, changes: ['-archive'] },
      { action: 'archive', threadId: 't2', ok: false, isTemporary: true, changes: ['-archive'] },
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

describe('holdsBackThread', () => {
  it('holds back only its own thread when the failure names one', () => {
    const failure = { action: 'send', threadId: 't1', ok: false }

    expect(holdsBackThread([failure], failure, 't1')).toBe(true)
    expect(holdsBackThread([failure], failure, 't2')).toBe(false)
  })

  it('holds back every thread where the same action did not go through when the failure names none', () => {
    const failure = { action: 'send', threadId: null, ok: false }
    const writes = [
      failure,
      { action: 'send', threadId: 't1', ok: true },
      { action: 'label', threadId: 't2', ok: true },
      { action: 'send', threadId: 't3', ok: false },
    ]

    expect(['t1', 't2', 't3', 't4'].filter(threadId => holdsBackThread(writes, failure, threadId))).toEqual([
      't2',
      't3',
      't4',
    ])
  })
})

describe('threadsWithUnsentReply', () => {
  it('is empty when no send failed, even when other writes did', () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'label', threadId: 't2', ok: false, changes: ['+Customs'] },
      { action: 'draft', threadId: null, ok: false },
    ]

    expect(threadsWithUnsentReply(writes, ['t1', 't2', 't3'])).toEqual([])
  })

  it('names the thread a send failed on until a later send to it goes through', () => {
    const failed = [
      { action: 'send', threadId: 't1', ok: false },
      { action: 'send', threadId: 't2', ok: false },
    ]
    const retried = [...failed, { action: 'send', threadId: 't1', ok: true }]

    expect(threadsWithUnsentReply(failed, ['t1', 't2', 't3'])).toEqual(['t1', 't2'])
    expect(threadsWithUnsentReply(retried, ['t1', 't2', 't3'])).toEqual(['t2'])
  })

  it('names every thread without a send that went through when a failed send names no thread', () => {
    const writes = [
      { action: 'send', threadId: 't1', ok: true },
      { action: 'send', threadId: null, ok: false },
    ]

    expect(threadsWithUnsentReply(writes, ['t1', 't2'])).toEqual(['t2'])
  })
})

describe('waitForGmailWrites', () => {
  it('returns once every write still running has gone through or failed, with each one logged', async () => {
    const writes = []
    let deliver
    let fail
    const sent = trackGmailWrite(
      writes,
      { action: 'send', threadId: 't1' },
      () => new Promise(resolve => (deliver = resolve))
    )
    const drafted = trackGmailWrite(
      writes,
      { action: 'draft', threadId: 't2' },
      () => new Promise((_r, reject) => (fail = reject))
    )
    drafted.catch(() => {})

    const waiting = waitForGmailWrites(writes)
    deliver({ sent: true })
    fail(new Error('Gmail request failed (500).'))
    await waiting

    expect(writes).toEqual([
      { action: 'send', threadId: 't1', ok: true },
      { action: 'draft', threadId: 't2', ok: false, isTemporary: false },
    ])
    await expect(sent).resolves.toEqual({ sent: true })
  })

  it('waits for a label or archive call still running too', async () => {
    const writes = []
    let finish

    trackGmailLabels(writes, { threadIds: ['t1'], remove: ['archive'], action: 'archive' }, () => {
      return new Promise(resolve => (finish = resolve))
    })

    const waiting = waitForGmailWrites(writes)
    finish({ threads: [{ threadId: 't1' }] })
    await waiting

    expect(writes).toEqual([{ action: 'archive', threadId: 't1', ok: true, changes: ['-archive'] }])
  })

  it('returns right away when no write is running', async () => {
    const writes = [{ action: 'send', threadId: 't1', ok: false }]

    await waitForGmailWrites(writes)
    await waitForGmailWrites([])

    expect(writes).toEqual([{ action: 'send', threadId: 't1', ok: false }])
  })
})

describe('claimUnansweredArchives', () => {
  it('claims what each archived conversation still lacks once a send to that conversation failed', () => {
    const writes = [
      { action: 'archive', threadId: 't1', ok: true, changes: ['-archive', '-markRead'] },
      { action: 'archive', threadId: 't2', ok: true, changes: ['-markRead'] },
      { action: 'archive', threadId: 't3', ok: false, changes: ['-archive'] },
      { action: 'archive', threadId: 't4', ok: true, changes: ['-archive'] },
      { action: 'send', threadId: 't1', ok: false },
      { action: 'send', threadId: 't2', ok: false },
      { action: 'send', threadId: 't3', ok: false },
      { action: 'send', threadId: null, ok: false },
    ]

    expect(claimUnansweredArchives(writes)).toEqual([
      { threadId: 't1', flags: ['archive', 'markRead'] },
      { threadId: 't2', flags: ['markRead'] },
    ])
  })

  it('leaves out what was put back, what is being put back and conversations whose reply went out', () => {
    const writes = [
      { action: 'archive', threadId: 't1', ok: true, changes: ['-archive', '-markRead'] },
      { action: 'archive', threadId: 't1', ok: true, changes: ['+archive', '+markRead'] },
      { action: 'archive', threadId: 't2', ok: true, changes: ['-archive'] },
      { action: 'send', threadId: 't2', ok: false },
      { action: 'send', threadId: 't2', ok: true },
      { action: 'archive', threadId: 't3', ok: true, changes: ['-archive'] },
      { action: 'send', threadId: 't1', ok: false },
      { action: 'send', threadId: 't3', ok: false },
    ]

    const claimed = claimUnansweredArchives(writes)
    const claimedWhileRunning = claimUnansweredArchives(writes)

    releaseArchiveClaim(writes, 't3')

    expect(claimed).toEqual([{ threadId: 't3', flags: ['archive'] }])
    expect(claimedWhileRunning).toEqual([])
    expect(claimUnansweredArchives(writes)).toEqual([{ threadId: 't3', flags: ['archive'] }])
  })
})

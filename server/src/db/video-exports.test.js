import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'

let queue = []
let calls = []

function tableName(ref) {
  return ref?.[Symbol.for('drizzle:Name')] ?? null
}

function makeChain(op, target) {
  const call = { op, target: tableName(target), steps: {} }

  calls.push(call)

  const record = name => {
    return value => {
      call.steps[name] = value

      return chain
    }
  }
  const chain = {
    from: table => {
      call.target = tableName(table)

      return chain
    },
    where: record('where'),
    set: record('set'),
    for: record('for'),
    orderBy: (...order) => {
      call.steps.orderBy = order

      return chain
    },
    limit: () => chain,
    returning: () => chain,
    then: (resolve, reject) => {
      const next = queue.shift()
      const promise = next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? [])

      return promise.then(resolve, reject)
    },
  }

  return chain
}

const handle = {
  select: () => makeChain('select'),
  update: table => makeChain('update', table),
  transaction: fn => fn(handle),
}

vi.mock('./index.js', () => ({ getDb: () => handle }))

const db = await import('./video-exports.js')

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const TARGET = { videoId: VIDEO_ID, userId: 7, version: 2 }
const JOB = { id: 41, videoId: VIDEO_ID, version: 2 }
const DIALECT = new PgDialect()

function updates() {
  return calls.filter(call => call.op === 'update' && call.target === 'video_versions')
}

function boundValues(call) {
  return DIALECT.sqlToQuery(call.steps.where).params
}

beforeEach(() => {
  queue = []
  calls = []
})

describe('requestExport', () => {
  it.each([
    ['no export yet', null],
    ['a failed export', 'failed'],
    ['a cancelled export', 'cancelled'],
  ])('queues the export of a ready version without an MP4 after %s', async (_label, exportStatus) => {
    queue = [[{ id: 41, status: 'ready', hasVideo: false, exportStatus, exportSubtitles: false }], []]

    expect(await db.requestExport(TARGET)).toBe('ok')
    expect(updates()).toHaveLength(1)

    const [update] = updates()

    expect(update.steps.set).toMatchObject({
      exportStatus: 'queued',
      exportProgress: null,
      exportEtaSeconds: null,
      exportError: null,
      exportCancelRequested: false,
      exportSubtitles: false,
    })
    expect(update.steps.set.exportQueuedAt).toBeInstanceOf(Date)
    expect(update.steps.set).not.toHaveProperty('status')
    expect(boundValues(update)).toEqual([41])
  })

  it.each([
    ['queued', { hasVideo: false, exportStatus: 'queued' }],
    ['exporting', { hasVideo: false, exportStatus: 'running' }],
    ['exported', { hasVideo: true, exportStatus: null }],
    ['exported, after a failed export', { hasVideo: true, exportStatus: 'failed' }],
  ])('creates no second job for a version already %s', async (_label, state) => {
    queue = [[{ id: 41, status: 'ready', ...state }]]

    expect(await db.requestExport(TARGET)).toBe('ok')
    expect(updates()).toHaveLength(0)
  })

  it('exports a version again, without its MP4 meanwhile, when the subtitles asked for change', async () => {
    queue = [[{ id: 41, status: 'ready', hasVideo: true, hasPlacedVoiceover: true, exportSubtitles: false }], []]

    expect(await db.requestExport(TARGET, { subtitles: true })).toBe('ok')
    expect(updates()).toHaveLength(1)
    expect(updates()[0].steps.set).toMatchObject({
      mp4: null,
      sizeBytes: null,
      exportedAt: null,
      exportStatus: 'queued',
      exportSubtitles: true,
    })
  })

  it('keeps the subtitles an earlier export asked for when the request says nothing about them', async () => {
    queue = [[{ id: 41, status: 'ready', hasVideo: false, exportStatus: 'failed', exportSubtitles: true }], []]

    expect(await db.requestExport(TARGET)).toBe('ok')
    expect(updates()).toHaveLength(1)
    expect(updates()[0].steps.set).toMatchObject({ exportStatus: 'queued', exportSubtitles: true })
  })

  it.each([
    ['the subtitles it already has', { subtitles: true }],
    ['no word on subtitles', {}],
  ])('keeps the MP4 of a version asked for %s', async (_label, options) => {
    queue = [[{ id: 41, status: 'ready', hasVideo: true, hasPlacedVoiceover: true, exportSubtitles: true }]]

    expect(await db.requestExport(TARGET, options)).toBe('ok')
    expect(updates()).toHaveLength(0)
  })

  it('refuses subtitles for a version whose voiceover was never placed', async () => {
    queue = [[{ id: 41, status: 'ready', hasVideo: false, hasPlacedVoiceover: false, exportStatus: null }]]

    expect(await db.requestExport(TARGET, { subtitles: true })).toBe('invalid')
    expect(updates()).toHaveLength(0)
  })

  it('refuses a version that is not ready and reports a missing one', async () => {
    queue = [[{ id: 41, status: 'running', hasVideo: false, exportStatus: null }], []]

    expect(await db.requestExport(TARGET)).toBe('conflict')
    expect(await db.requestExport({ ...TARGET, version: 9 })).toBe('not_found')
    expect(updates()).toHaveLength(0)
  })
})

describe('cancelExport', () => {
  it('cancels a queued export at once and leaves the version alone', async () => {
    queue = [[{ id: 41 }]]

    expect(await db.cancelExport(TARGET)).toEqual({ status: 'cancelled', versionId: 41 })
    expect(updates()).toHaveLength(1)
    expect(updates()[0].steps.set).toEqual({ exportStatus: 'cancelled', exportProgress: null, exportEtaSeconds: null })
  })

  it('asks a running export to stop', async () => {
    queue = [[], [{ id: 41 }]]

    expect(await db.cancelExport(TARGET)).toEqual({ status: 'cancelling', versionId: 41 })
    expect(updates()).toHaveLength(2)
    expect(updates()[1].steps.set).toEqual({ exportCancelRequested: true })
  })

  it('says there is nothing to cancel, or that the version is missing', async () => {
    queue = [[], [], [{ id: 41, status: 'ready' }], [], [], []]

    expect(await db.cancelExport(TARGET)).toEqual({ status: 'idle' })
    expect(await db.cancelExport(TARGET)).toEqual({ status: 'not_found' })
  })
})

describe('claimNextExport', () => {
  it('returns null when no export is queued', async () => {
    queue = [[]]

    expect(await db.claimNextExport()).toBeNull()
  })

  it('locks the oldest queued export, marks it running and returns it with its video', async () => {
    const video = { id: VIDEO_ID, userId: 7, title: 'Refunds' }

    queue = [[{ id: 41 }], [{ id: 41, videoId: VIDEO_ID, version: 2 }], [video]]

    expect(await db.claimNextExport()).toEqual({ id: 41, videoId: VIDEO_ID, version: 2, video })
    expect(updates()).toHaveLength(1)
    expect(updates()[0].steps.set).toMatchObject({
      exportStatus: 'running',
      exportProgress: 0,
      exportError: null,
      exportCancelRequested: false,
    })
    expect(updates()[0].steps.set).not.toHaveProperty('status')
  })
})

describe('saveExportProgress', () => {
  it('saves the progress and the time left, returns the cancel flag, and null once the export no longer runs', async () => {
    queue = [[{ cancelRequested: false }], []]

    expect(await db.saveExportProgress(41, { progress: 40, etaSeconds: 90, events: [] })).toEqual({
      cancelRequested: false,
    })
    expect(await db.saveExportProgress(41, { progress: 50, etaSeconds: 60 })).toBeNull()
    expect(updates().map(update => update.steps.set)).toEqual([
      { exportProgress: 40, exportEtaSeconds: 90 },
      { exportProgress: 50, exportEtaSeconds: 60 },
    ])
  })
})

describe('completeExport', () => {
  it('stores the MP4 and keeps the two most recently exported ones', async () => {
    const mp4 = Buffer.from('mp4')

    queue = [[{ id: 41 }], [{ id: 41 }, { id: 30 }, { id: 20 }, { id: 10 }], []]

    expect(await db.completeExport(JOB, { mp4, sizeBytes: 3, durationMs: 7000 })).toBe(true)
    expect(updates()).toHaveLength(2)

    const [stored, dropped] = updates()

    expect(stored.steps.set).toMatchObject({ exportStatus: null, exportProgress: null, mp4, sizeBytes: 3 })
    expect(stored.steps.set.exportedAt).toBeInstanceOf(Date)
    expect(stored.steps.set).not.toHaveProperty('status')
    expect(dropped.steps.set).toEqual({ mp4: null })
    expect(boundValues(dropped)).toEqual([20, 10])
  })

  it('drops nothing while two or fewer versions have an MP4', async () => {
    queue = [[{ id: 41 }], [{ id: 41 }, { id: 30 }]]

    await db.completeExport(JOB, { mp4: Buffer.from('x'), sizeBytes: 1, durationMs: 1 })

    expect(updates()).toHaveLength(1)
  })

  it('stores nothing for an export that was cancelled or deleted meanwhile', async () => {
    queue = [[]]

    expect(await db.completeExport(JOB, { mp4: Buffer.from('x'), sizeBytes: 1, durationMs: 1 })).toBe(false)
    expect(updates()).toHaveLength(1)
  })
})

describe('failExport', () => {
  it('fails a running export with its error, and nothing else', async () => {
    queue = [[{ id: 41 }], []]

    expect(await db.failExport(JOB, { error: 'Boom.' })).toBe(true)
    expect(await db.failExport(JOB, { error: 'Boom.' })).toBe(false)
    expect(updates()).toHaveLength(2)
    expect(updates()[0].steps.set).toEqual({
      exportStatus: 'failed',
      exportProgress: null,
      exportEtaSeconds: null,
      exportError: 'Boom.',
    })
    expect(updates()[1].steps.set).toEqual(updates()[0].steps.set)
  })
})

describe('markExportCancelled', () => {
  it('marks an export cancelled', async () => {
    queue = [[{ id: 41 }], []]

    expect(await db.markExportCancelled(41)).toBe(true)
    expect(await db.markExportCancelled(41)).toBe(false)
    expect(updates()).toHaveLength(2)
    expect(updates()[0].steps.set).toMatchObject({ exportStatus: 'cancelled' })
    expect(updates()[1].steps.set).toEqual(updates()[0].steps.set)
  })
})

describe('requeueInterruptedExports', () => {
  it('cancels the interrupted exports whose cancel was requested and queues the rest again', async () => {
    queue = [[], [{ id: 1 }, { id: 2 }]]

    expect(await db.requeueInterruptedExports()).toBe(2)
    expect(updates()).toHaveLength(2)

    const [cancelled, requeued] = updates()

    expect(cancelled.steps.set).toEqual({ exportStatus: 'cancelled', exportProgress: null, exportEtaSeconds: null })
    expect(requeued.steps.set).toEqual({ exportStatus: 'queued', exportProgress: null, exportEtaSeconds: null })
  })
})

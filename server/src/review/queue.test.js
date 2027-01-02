import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const POLL_MS = 5_000
const DEBOUNCE_MS = 120_000
const MAX_RESTARTS = 3

const table = { rows: [], nextId: 1 }

function isWaiting(row) {
  return row.status === 'queued' && row.notBefore > Date.now()
}

function isReplacedBy(job, row) {
  if (row.job.dedupeKey === job.dedupeKey) return true

  return Boolean(job.supersedeKey) && row.job.supersedeKey === job.supersedeKey
}

const mockSaveReviewJob = vi.fn(async job => {
  const twin = table.rows.find(row => row.job.dedupeKey === job.dedupeKey)

  if (twin && !isWaiting(twin)) return { accepted: false, reason: 'in-flight' }

  const replaced = table.rows.filter(row => isReplacedBy(job, row))

  table.rows = table.rows.filter(row => !replaced.includes(row))
  table.rows.push({
    id: table.nextId++,
    job,
    status: 'queued',
    attempts: 0,
    notBefore: Date.now() + (job.delayMs ?? 0),
  })

  return { accepted: true, superseded: replaced.length > 0, replacedIds: replaced.map(row => row.id) }
})

const mockClaimNextReviewJob = vi.fn(async busySupersedeKeys => {
  const row = table.rows.find(
    candidate =>
      candidate.status === 'queued' &&
      candidate.notBefore <= Date.now() &&
      !busySupersedeKeys.includes(candidate.job.supersedeKey)
  )

  if (!row) return null

  row.status = 'running'
  row.attempts++

  return { id: row.id, job: row.job, review: { id: row.id * 10, attempt: row.attempts } }
})

const mockRequeueInterruptedReviewJobs = vi.fn(async maxAttempts => {
  const running = table.rows.filter(row => row.status === 'running')
  const abandoned = running.filter(row => row.attempts >= maxAttempts)

  table.rows = table.rows.filter(row => !abandoned.includes(row))
  for (const row of table.rows) row.status = 'queued'

  return { abandoned: abandoned.map(row => row.job), requeued: running.length - abandoned.length }
})

const mockFindReviewJobIds = vi.fn(async ids => {
  return new Set(table.rows.filter(row => ids.includes(row.id)).map(row => row.id))
})

const mockFinishReviewJob = vi.fn(async id => {
  table.rows = table.rows.filter(row => row.id !== id)
})

vi.mock('../db/review-jobs.js', () => ({
  saveReviewJob: mockSaveReviewJob,
  claimNextReviewJob: mockClaimNextReviewJob,
  requeueInterruptedReviewJobs: mockRequeueInterruptedReviewJobs,
  findReviewJobIds: mockFindReviewJobIds,
  finishReviewJob: mockFinishReviewJob,
}))

const { ReviewQueue } = await import('./queue.js')

function deferred() {
  let resolve
  const promise = new Promise(res => {
    resolve = res
  })

  return { promise, resolve }
}

function untilAborted(signal) {
  return new Promise(resolve => signal.addEventListener('abort', resolve))
}

function tick() {
  return new Promise(res => setImmediate(res))
}

const silentLogger = { log: vi.fn(), error: vi.fn() }

function storedStatuses() {
  return table.rows.map(row => `${row.job.dedupeKey}:${row.status}`)
}

function startedKeys(processor) {
  return processor.mock.calls.map(([job]) => job.dedupeKey)
}

describe('ReviewQueue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    table.rows = []
    table.nextId = 1
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('requires a processor', () => {
    expect(() => new ReviewQueue({})).toThrow(/processor/)
  })

  it('rejects jobs without a dedupe key without storing them', async () => {
    const queue = new ReviewQueue({ processor: vi.fn() })

    expect(await queue.enqueue({})).toEqual({ accepted: false, reason: 'invalid-job' })
    expect(await queue.enqueue(null)).toEqual({ accepted: false, reason: 'invalid-job' })
    expect(mockSaveReviewJob).not.toHaveBeenCalled()
  })

  it('starts a stored job right away, one at a time in order, and deletes it once done', async () => {
    const gates = { a: deferred(), b: deferred() }
    const processor = vi.fn(job => gates[job.dedupeKey].promise)
    const queue = new ReviewQueue({ processor, logger: silentLogger })

    queue.start()
    await queue.enqueue({ dedupeKey: 'a' })
    await queue.enqueue({ dedupeKey: 'b' })
    await tick()

    expect(startedKeys(processor)).toEqual(['a'])
    expect(storedStatuses()).toEqual(['a:running', 'b:queued'])

    gates.a.resolve()
    await tick()

    expect(startedKeys(processor)).toEqual(['a', 'b'])
    expect(storedStatuses()).toEqual(['b:running'])

    gates.b.resolve()
    await tick()

    expect(table.rows).toEqual([])
  })

  it('hands the processor the review of the job it claimed and closes both once done', async () => {
    const processor = vi.fn(async () => {})
    const queue = new ReviewQueue({ processor, logger: silentLogger })

    queue.start()
    await queue.enqueue({ dedupeKey: 'repo#1@sha', supersedeKey: 'repo#1' })
    await tick()

    expect(processor).toHaveBeenCalledTimes(1)
    expect(processor.mock.calls[0][1].review).toEqual({ id: 10, attempt: 1 })
    expect(mockFinishReviewJob).toHaveBeenCalledTimes(1)
    expect(mockFinishReviewJob).toHaveBeenCalledWith(1, { id: 10, attempt: 1 })
  })

  it('runs jobs in parallel up to the concurrency limit', async () => {
    const processor = vi.fn(() => new Promise(() => {}))
    const queue = new ReviewQueue({ processor, concurrency: 2, logger: silentLogger })

    await queue.enqueue({ dedupeKey: 'a' })
    await queue.enqueue({ dedupeKey: 'b' })
    await queue.enqueue({ dedupeKey: 'c' })
    queue.start()
    await tick()

    expect(startedKeys(processor)).toEqual(['a', 'b'])
  })

  it('stores jobs in a task that does not hold the lock, but never processes them', async () => {
    const processor = vi.fn()
    const queue = new ReviewQueue({ processor, logger: silentLogger })

    expect(await queue.enqueue({ dedupeKey: 'repo#1@sha', supersedeKey: 'repo#1' })).toEqual({
      accepted: true,
      superseded: false,
    })
    await vi.advanceTimersByTimeAsync(POLL_MS * 3)

    expect(processor).not.toHaveBeenCalled()
    expect(storedStatuses()).toEqual(['repo#1@sha:queued'])
  })

  it('keeps a stored job across a restart and runs it in the task that takes the lock', async () => {
    const before = new ReviewQueue({ processor: vi.fn(), logger: silentLogger })
    await before.enqueue({ dedupeKey: 'repo#1@sha', supersedeKey: 'repo#1' })

    const processor = vi.fn(async () => {})
    const after = new ReviewQueue({ processor, logger: silentLogger })
    after.start()
    await tick()

    expect(processor).toHaveBeenCalledTimes(1)
    expect(processor.mock.calls[0][0]).toEqual({ dedupeKey: 'repo#1@sha', supersedeKey: 'repo#1' })
    expect(table.rows).toEqual([])
  })

  it('queues a job a restart cut again, and reports it failed after three cuts', async () => {
    const job = { kind: 'review_requested', dedupeKey: 'repo#1@sha', supersedeKey: 'repo#1' }
    const processor = vi.fn((_job, { signal }) => untilAborted(signal))
    const onAbandoned = vi.fn(async () => {})
    await new ReviewQueue({ processor, logger: silentLogger }).enqueue(job)

    for (let run = 1; run <= MAX_RESTARTS; run++) {
      const task = new ReviewQueue({ processor, onAbandoned, logger: silentLogger })
      task.start()
      await tick()
      task.stop()
      await tick()

      expect(processor).toHaveBeenCalledTimes(run)
      expect(processor.mock.calls[run - 1][0]).toEqual(job)
      expect(storedStatuses()).toEqual(['repo#1@sha:running'])
    }

    new ReviewQueue({ processor, onAbandoned, logger: silentLogger }).start()
    await tick()

    expect(startedKeys(processor)).toEqual(['repo#1@sha', 'repo#1@sha', 'repo#1@sha'])
    expect(onAbandoned).toHaveBeenCalledTimes(1)
    expect(onAbandoned).toHaveBeenCalledWith(job)
    expect(table.rows).toEqual([])
    expect(silentLogger.log).toHaveBeenCalledTimes(2)
    expect(silentLogger.log).toHaveBeenCalledWith('[review] Resuming 1 review job(s) a restart interrupted')
    expect(silentLogger.error).toHaveBeenCalledTimes(1)
    expect(silentLogger.error).toHaveBeenCalledWith('[review] Gave up on repo#1@sha: 3 restarts interrupted it')
  })

  it('keeps trying to resume the interrupted jobs until the table answers, and claims none before', async () => {
    const processor = vi.fn(async () => {})
    const logger = { log: vi.fn(), error: vi.fn() }
    const queue = new ReviewQueue({ processor, logger })
    await queue.enqueue({ dedupeKey: 'repo#1@sha', supersedeKey: 'repo#1' })
    mockRequeueInterruptedReviewJobs.mockRejectedValueOnce(new Error('db down'))

    queue.start()
    await tick()

    expect(mockClaimNextReviewJob).not.toHaveBeenCalled()
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith('[review] Failed to process the review queue:', expect.any(Error))

    await vi.advanceTimersByTimeAsync(POLL_MS)
    await tick()

    expect(mockRequeueInterruptedReviewJobs).toHaveBeenCalledTimes(2)
    expect(mockRequeueInterruptedReviewJobs).toHaveBeenCalledWith(MAX_RESTARTS)
    expect(startedKeys(processor)).toEqual(['repo#1@sha'])
  })

  it('claims nothing when it stops before the interrupted jobs are resumed', async () => {
    const recovery = deferred()
    const processor = vi.fn()
    const queue = new ReviewQueue({ processor, logger: silentLogger })
    await queue.enqueue({ dedupeKey: 'repo#1@sha', supersedeKey: 'repo#1' })
    mockRequeueInterruptedReviewJobs.mockImplementationOnce(async () => {
      await recovery.promise

      return { abandoned: [], requeued: 0 }
    })

    queue.start()
    queue.stop()
    recovery.resolve()
    await vi.advanceTimersByTimeAsync(POLL_MS)
    await tick()

    expect(mockClaimNextReviewJob).not.toHaveBeenCalled()
    expect(processor).not.toHaveBeenCalled()
    expect(storedStatuses()).toEqual(['repo#1@sha:queued'])
  })

  it('launches nothing it claimed after it stopped, and leaves that job running for the next task', async () => {
    const claim = deferred()
    const processor = vi.fn()
    const queue = new ReviewQueue({ processor, logger: silentLogger })
    await queue.enqueue({ dedupeKey: 'repo#1@sha', supersedeKey: 'repo#1' })
    const claimFromTable = mockClaimNextReviewJob.getMockImplementation()
    mockClaimNextReviewJob.mockImplementationOnce(async busySupersedeKeys => {
      await claim.promise

      return claimFromTable(busySupersedeKeys)
    })

    queue.start()
    await tick()
    queue.stop()
    claim.resolve()
    await tick()

    expect(mockClaimNextReviewJob).toHaveBeenCalledTimes(1)
    expect(mockClaimNextReviewJob).toHaveBeenCalledWith([])
    expect(processor).not.toHaveBeenCalled()
    expect(mockFinishReviewJob).not.toHaveBeenCalled()
    expect(storedStatuses()).toEqual(['repo#1@sha:running'])
  })

  it('leaves the queued and running jobs stored when it stops, without closing the review it aborted', async () => {
    const processor = vi.fn((job, { signal }) => untilAborted(signal))
    const queue = new ReviewQueue({ processor, logger: silentLogger })

    queue.start()
    await queue.enqueue({ dedupeKey: 'repo#1@sha', supersedeKey: 'repo#1' })
    await queue.enqueue({ dedupeKey: 'repo#2@sha', supersedeKey: 'repo#2' })
    await tick()
    queue.stop()
    await vi.advanceTimersByTimeAsync(POLL_MS)

    expect(startedKeys(processor)).toEqual(['repo#1@sha'])
    expect(processor.mock.calls[0][1].signal.aborted).toBe(true)
    expect(mockFinishReviewJob).not.toHaveBeenCalled()
    expect(storedStatuses()).toEqual(['repo#1@sha:running', 'repo#2@sha:queued'])
  })

  it('rejects a duplicate job while it is queued or running', async () => {
    const gate = deferred()
    const processor = vi.fn(() => gate.promise)
    const queue = new ReviewQueue({ processor, logger: silentLogger })

    expect(await queue.enqueue({ dedupeKey: 'repo#1@sha' })).toEqual({ accepted: true, superseded: false })
    expect(await queue.enqueue({ dedupeKey: 'repo#1@sha' })).toEqual({ accepted: false, reason: 'in-flight' })

    queue.start()
    await tick()

    expect(await queue.enqueue({ dedupeKey: 'repo#1@sha' })).toEqual({ accepted: false, reason: 'in-flight' })

    gate.resolve()
    await tick()

    expect(startedKeys(processor)).toEqual(['repo#1@sha'])
    expect(await queue.enqueue({ dedupeKey: 'repo#1@sha' })).toEqual({ accepted: true, superseded: false })
  })

  it('aborts the running review of a PR when a newer job replaces it and runs the newer one once it stops', async () => {
    const processor = vi.fn((job, { signal }) => {
      if (job.dedupeKey === 'repo#1@old') return untilAborted(signal)
      return Promise.resolve()
    })
    const queue = new ReviewQueue({ processor, concurrency: 2, logger: silentLogger })

    queue.start()
    await queue.enqueue({ dedupeKey: 'repo#1@old', supersedeKey: 'repo#1' })
    await tick()
    const result = await queue.enqueue({ dedupeKey: 'repo#1@new', supersedeKey: 'repo#1' })

    expect(result).toEqual({ accepted: true, superseded: true })
    expect(processor.mock.calls[0][1].signal.aborted).toBe(true)

    await tick()

    expect(startedKeys(processor)).toEqual(['repo#1@old', 'repo#1@new'])
    expect(processor.mock.calls[1][1].signal.aborted).toBe(false)
  })

  it('never runs two reviews of the same PR at once, even with spare concurrency', async () => {
    const gate = deferred()
    const processor = vi.fn(() => gate.promise)
    const queue = new ReviewQueue({ processor, concurrency: 3, logger: silentLogger })

    queue.start()
    await queue.enqueue({ dedupeKey: 'repo#1@old', supersedeKey: 'repo#1' })
    await tick()
    await queue.enqueue({ dedupeKey: 'repo#1@new', supersedeKey: 'repo#1' })
    await queue.enqueue({ dedupeKey: 'repo#2@sha', supersedeKey: 'repo#2' })
    await tick()

    expect(startedKeys(processor)).toEqual(['repo#1@old', 'repo#2@sha'])

    gate.resolve()
    await tick()

    expect(startedKeys(processor)).toEqual(['repo#1@old', 'repo#2@sha', 'repo#1@new'])
  })

  it('aborts a running review once another task replaces its job', async () => {
    const processor = vi.fn((job, { signal }) => untilAborted(signal))
    const queue = new ReviewQueue({ processor, logger: silentLogger })

    queue.start()
    await queue.enqueue({ dedupeKey: 'repo#1@old', supersedeKey: 'repo#1' })
    await tick()
    await new ReviewQueue({ processor, logger: silentLogger }).enqueue({
      dedupeKey: 'repo#1@new',
      supersedeKey: 'repo#1',
    })

    expect(processor.mock.calls[0][1].signal.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(POLL_MS)
    await tick()

    expect(processor.mock.calls[0][1].signal.aborted).toBe(true)
    expect(startedKeys(processor)).toEqual(['repo#1@old', 'repo#1@new'])
  })

  it('stops a review cancelled from any task within a poll, and starts the next one only once its run has ended', async () => {
    const stopped = deferred()
    const processor = vi.fn((job, { signal }) => {
      if (job.dedupeKey !== 'repo#1@a') return new Promise(() => {})

      return untilAborted(signal).then(() => stopped.promise)
    })
    const queue = new ReviewQueue({ processor, logger: silentLogger })

    queue.start()
    await queue.enqueue({ dedupeKey: 'repo#1@a', supersedeKey: 'repo#1' })
    await queue.enqueue({ dedupeKey: 'repo#2@b', supersedeKey: 'repo#2' })
    await tick()
    table.rows = table.rows.filter(row => row.job.dedupeKey !== 'repo#1@a')

    await vi.advanceTimersByTimeAsync(POLL_MS)
    await tick()

    expect(processor.mock.calls[0][1].signal.aborted).toBe(true)
    expect(startedKeys(processor)).toEqual(['repo#1@a'])

    stopped.resolve()
    await tick()
    await tick()

    expect(startedKeys(processor)).toEqual(['repo#1@a', 'repo#2@b'])
  })

  it('runs a pushed job once its debounce is over, only for the newest push', async () => {
    const processor = vi.fn(async () => {})
    const queue = new ReviewQueue({ processor, logger: silentLogger })

    queue.start()
    await queue.enqueue({ dedupeKey: 'repo#1@a', supersedeKey: 'repo#1', delayMs: DEBOUNCE_MS })
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS / 2)
    const result = await queue.enqueue({ dedupeKey: 'repo#1@b', supersedeKey: 'repo#1', delayMs: DEBOUNCE_MS })
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1)

    expect(result).toEqual({ accepted: true, superseded: true })
    expect(processor).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(POLL_MS)
    await tick()

    expect(startedKeys(processor)).toEqual(['repo#1@b'])
  })

  it('keeps processing after a job fails', async () => {
    const processor = vi.fn(async job => {
      if (job.dedupeKey === 'boom') throw new Error('exploded')
    })
    const logger = { log: vi.fn(), error: vi.fn() }
    const queue = new ReviewQueue({ processor, logger })

    await queue.enqueue({ dedupeKey: 'boom' })
    await queue.enqueue({ dedupeKey: 'fine' })
    queue.start()
    await tick()

    expect(startedKeys(processor)).toEqual(['boom', 'fine'])
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      '[review] Job failed (boom):',
      expect.objectContaining({ message: 'exploded' })
    )
    expect(table.rows).toEqual([])
  })

  it('logs and carries on when the table cannot be read or written', async () => {
    const processor = vi.fn((job, { signal }) => untilAborted(signal))
    const logger = { log: vi.fn(), error: vi.fn() }
    const queue = new ReviewQueue({ processor, logger })
    mockClaimNextReviewJob.mockRejectedValueOnce(new Error('db down'))

    queue.start()
    await tick()

    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith('[review] Failed to process the review queue:', expect.any(Error))

    await queue.enqueue({ dedupeKey: 'repo#1@sha', supersedeKey: 'repo#1' })
    await tick()
    mockFindReviewJobIds.mockRejectedValueOnce(new Error('db down'))
    await vi.advanceTimersByTimeAsync(POLL_MS)

    expect(logger.error).toHaveBeenCalledTimes(2)
    expect(logger.error).toHaveBeenCalledWith('[review] Failed to check the running review jobs:', expect.any(Error))

    mockFinishReviewJob.mockRejectedValueOnce(new Error('db down'))
    table.rows = []
    await vi.advanceTimersByTimeAsync(POLL_MS)
    await tick()

    expect(logger.error).toHaveBeenCalledTimes(3)
    expect(logger.error).toHaveBeenCalledWith(
      '[review] Failed to delete the finished review job repo#1@sha:',
      expect.any(Error)
    )
  })
})

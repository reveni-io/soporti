import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { REVIEW_OUTPUT_ERROR, REVIEW_TURN_LIMIT_ERROR } from '../constants.js'

const mockUpdateRunningReview = vi.fn()
const mockCompleteRunningReview = vi.fn()
const mockUpdateStoredPullRequest = vi.fn()
const mockCountCommitsSince = vi.fn()
const mockSaveReviewFindings = vi.fn()
const mockSaveCheckedFixes = vi.fn()
const mockSaveFindingThreads = vi.fn()
vi.mock('../db/pr-review-findings.js', () => ({
  saveReviewFindings: mockSaveReviewFindings,
  saveCheckedFixes: mockSaveCheckedFixes,
}))
vi.mock('./thread-reading.js', () => ({ saveFindingThreads: mockSaveFindingThreads }))
vi.mock('./pr-changes.js', () => ({ countCommitsSince: mockCountCommitsSince }))
vi.mock('../db/pr-reviews.js', () => ({
  updateRunningReview: mockUpdateRunningReview,
  completeRunningReview: mockCompleteRunningReview,
  updateStoredPullRequest: mockUpdateStoredPullRequest,
}))

const { createReviewRecord } = await import('./record.js')

const RUN = { id: 40, attempt: 2 }
const PROGRESS_INTERVAL_MS = 1000
const START_ISO = '2026-12-31T10:00:00.000Z'
const START = new Date(START_ISO)
const HEAD_SHA = 'b71e04d'
const MODEL_ID = 'claude-haiku-5-5'
const NO_TOKENS = { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0 }

function writes() {
  return [...mockUpdateRunningReview.mock.calls, ...mockCompleteRunningReview.mock.calls].map(([, fields]) => fields)
}

function lastWrite() {
  return writes().at(-1)
}

function usage(inputTokens, outputTokens, cachedInputTokens = 0, cacheWriteTokens = 0) {
  return { requests: 1, inputTokens, outputTokens, cachedInputTokens, cacheWriteTokens }
}

describe('createReviewRecord', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(START)
    mockUpdateRunningReview.mockResolvedValue(undefined)
    mockCompleteRunningReview.mockResolvedValue(undefined)
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'open' })
    mockCountCommitsSince.mockResolvedValue(undefined)
    mockSaveReviewFindings.mockResolvedValue(undefined)
    mockSaveCheckedFixes.mockResolvedValue(undefined)
    mockSaveFindingThreads.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('writes the progress of the run at once, then at most once per second with the latest state', async () => {
    const record = createReviewRecord(RUN)

    record.step('code')
    await vi.advanceTimersByTimeAsync(0)
    record.step('reading')
    record.planChecks(6)
    await vi.advanceTimersByTimeAsync(PROGRESS_INTERVAL_MS / 2)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(PROGRESS_INTERVAL_MS / 2)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(2)
    expect(mockUpdateRunningReview).toHaveBeenNthCalledWith(1, RUN, expect.objectContaining({ step: 'code' }))
    expect(mockUpdateRunningReview).toHaveBeenNthCalledWith(
      2,
      RUN,
      expect.objectContaining({ step: 'reading', checksTotal: 6 })
    )
  })

  it('records each step with when it started and how long it took', async () => {
    const record = createReviewRecord(RUN)

    record.step('code')
    await vi.advanceTimersByTimeAsync(14_000)
    record.step('reading')
    await vi.advanceTimersByTimeAsync(25_000)
    record.step('finding')
    await vi.advanceTimersByTimeAsync(PROGRESS_INTERVAL_MS)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(3)
    expect(lastWrite().steps).toEqual([
      { name: 'code', startedAt: START_ISO, durationMs: 14_000 },
      { name: 'reading', startedAt: '2026-12-31T10:00:14.000Z', durationMs: 25_000 },
      { name: 'finding', startedAt: '2026-12-31T10:00:39.000Z', durationMs: null },
    ])
  })

  it('records every planned pass with what it looks at, then its status, how long it took and what it proposed', async () => {
    const record = createReviewRecord(RUN)
    const overview = { lens: 'overview', part: null, parts: null, paths: null }
    const shard = { lens: 'correctness', part: 1, parts: 2, paths: ['src/cart/CartDrawer.jsx'] }
    const security = { lens: 'security', part: null, parts: null, paths: null }
    const waiting = { status: 'waiting', startedAt: null, durationMs: null, proposed: null }

    record.planPasses([overview, shard, security])

    const endOverview = record.startPass(0)
    const endShard = record.startPass(1)

    await vi.advanceTimersByTimeAsync(52_000)
    endOverview({ status: 'completed', proposed: null, wrappedUp: false })
    await vi.advanceTimersByTimeAsync(PROGRESS_INTERVAL_MS)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(2)
    expect(lastWrite().passes).toEqual([
      { ...overview, status: 'completed', startedAt: START_ISO, durationMs: 52_000, proposed: null, wrappedUp: false },
      { ...shard, status: 'running', startedAt: START_ISO, durationMs: null, proposed: null },
      { ...security, ...waiting },
    ])

    endShard({ status: 'completed', proposed: 3, wrappedUp: true })
    await vi.advanceTimersByTimeAsync(PROGRESS_INTERVAL_MS)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(3)
    expect(lastWrite().passes[1]).toMatchObject({
      status: 'completed',
      durationMs: 53_000,
      proposed: 3,
      wrappedUp: true,
    })
  })

  it('records the changed files no pass reviewed, without a secret in their paths', async () => {
    const record = createReviewRecord(RUN)
    const secretPath = 'config/ghp_abcdefghijklmnopqrstuvwxyz0123456789.js'

    record.unreviewed(['src/routes/orders.js', secretPath])
    await vi.advanceTimersByTimeAsync(0)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(1)
    expect(lastWrite().notReviewed).toEqual(['src/routes/orders.js', 'config/[redacted].js'])
  })

  it('counts the checks planned and the ones done', async () => {
    const record = createReviewRecord(RUN)

    record.planChecks(3)
    record.checkDone()
    record.checkDone()
    await vi.advanceTimersByTimeAsync(0)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(1)
    expect(lastWrite()).toMatchObject({ checksTotal: 3, checksDone: 2 })
  })

  it('adds up the tokens of every agent run and keeps the model they ran on', async () => {
    const record = createReviewRecord(RUN)

    record.addUsage({ modelId: MODEL_ID, usage: usage(1000, 50, 800, 100) })
    record.addUsage({ modelId: MODEL_ID, usage: usage(500, 20, 400) })
    record.addUsage({ modelId: MODEL_ID, usage: null })
    await vi.advanceTimersByTimeAsync(0)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(1)
    expect(lastWrite()).toMatchObject({
      model: MODEL_ID,
      inputTokens: 1500,
      outputTokens: 70,
      cachedInputTokens: 1200,
      cacheWriteTokens: 100,
    })
  })

  it('records a done review with its result after the last progress, and writes no progress after it', async () => {
    const record = createReviewRecord(RUN)

    record.step('posting')
    await vi.advanceTimersByTimeAsync(8000)
    record.checkDone()
    await record.done({ headSha: HEAD_SHA, summary: 'Saves the scroll.', approved: false })
    await vi.advanceTimersByTimeAsync(5000)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(1)
    expect(lastWrite()).toEqual({
      step: 'posting',
      steps: [{ name: 'posting', startedAt: START_ISO, durationMs: 8000 }],
      passes: [],
      checksDone: 1,
      checksTotal: 0,
      notReviewed: null,
      model: null,
      ...NO_TOKENS,
      headSha: HEAD_SHA,
      summary: 'Saves the scroll.',
      approved: false,
      status: 'done',
      finishedAt: new Date('2026-12-31T10:00:08.000Z'),
    })
    expect(writes().filter(fields => fields.status)).toHaveLength(1)
    expect(mockCompleteRunningReview).toHaveBeenCalledTimes(1)
    expect(mockCompleteRunningReview).toHaveBeenCalledWith(RUN, lastWrite())
  })

  it('resolves without counting commits when the PR is still on the reviewed commit', async () => {
    mockCompleteRunningReview.mockResolvedValue(null)
    const logger = { error: vi.fn() }

    const record = createReviewRecord(RUN, { repoFullName: 'acme/shop', logger })

    await expect(record.done({ headSha: 'b71e04d' })).resolves.toBeUndefined()
    expect(logger.error).not.toHaveBeenCalled()
    expect(mockCountCommitsSince).not.toHaveBeenCalled()
  })

  it('counts the commits pushed while it ran from the commit it reviewed', async () => {
    const moved = { pullRequestId: 5, reviewedSha: 'b71e04d', headSha: 'c0ffee1' }
    mockCompleteRunningReview.mockResolvedValue(moved)

    await createReviewRecord(RUN, { repoFullName: 'acme/shop' }).done({ headSha: 'b71e04d' })

    expect(mockCountCommitsSince).toHaveBeenCalledTimes(1)
    expect(mockCountCommitsSince).toHaveBeenCalledWith('acme/shop', moved)
  })

  it('logs commits that cannot be counted and still ends the review', async () => {
    mockCompleteRunningReview.mockResolvedValue({ pullRequestId: 5, reviewedSha: 'b71e04d', headSha: 'c0ffee1' })
    mockCountCommitsSince.mockRejectedValue(new Error('Bad gateway'))
    const logger = { error: vi.fn() }

    const record = createReviewRecord(RUN, { repoFullName: 'acme/shop', logger })

    await expect(record.done({ headSha: 'b71e04d' })).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the new commits of review ${RUN.id}:`,
      expect.any(Error)
    )
  })

  it('stores what GitHub says about the PR of the review', async () => {
    const pr = { number: 12, state: 'open', title: 'Keep the cart scroll', head: { sha: 'b71e04d' } }

    await createReviewRecord(RUN, { repoFullName: 'acme/shop' }).pullRequest(pr)
    await createReviewRecord(null, { repoFullName: 'acme/shop' }).pullRequest(pr)

    expect(mockUpdateStoredPullRequest).toHaveBeenCalledTimes(1)
    expect(mockUpdateStoredPullRequest).toHaveBeenCalledWith('acme/shop', pr)
  })

  it('logs a PR that cannot be stored and carries on', async () => {
    mockUpdateStoredPullRequest.mockRejectedValue(new Error('db down'))
    const logger = { error: vi.fn() }

    const record = createReviewRecord(RUN, { repoFullName: 'acme/shop', logger })

    await expect(record.pullRequest({ number: 12 })).resolves.toBeUndefined()

    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the pull request of review ${RUN.id}:`,
      expect.any(Error)
    )
  })

  it('saves the threads the review read under the PR it stored', async () => {
    const reading = { readAt: START, threads: [{ id: 'PRRT_a', comments: [] }] }
    const record = createReviewRecord(RUN, { repoFullName: 'acme/shop' })

    await record.pullRequest({ number: 12 })
    await record.threads(reading, { reviewerLogin: 'soporti-bot' })

    expect(mockSaveFindingThreads).toHaveBeenCalledTimes(1)
    expect(mockSaveFindingThreads).toHaveBeenCalledWith(5, reading, { reviewerLogin: 'soporti-bot' })
  })

  it('saves no threads without a reading, a stored PR or a stored review', async () => {
    const reading = { readAt: START, threads: [] }
    const withoutReading = createReviewRecord(RUN, { repoFullName: 'acme/shop' })
    const withoutPullRequest = createReviewRecord(RUN, { repoFullName: 'acme/shop' })
    const withoutReview = createReviewRecord(null, { repoFullName: 'acme/shop' })

    await withoutReading.pullRequest({ number: 12 })
    await withoutReading.threads(null, { reviewerLogin: 'soporti-bot' })
    mockUpdateStoredPullRequest.mockResolvedValueOnce(null)
    await withoutPullRequest.pullRequest({ number: 12 })
    await withoutPullRequest.threads(reading, { reviewerLogin: 'soporti-bot' })
    await withoutReview.pullRequest({ number: 12 })
    await withoutReview.threads(reading, { reviewerLogin: 'soporti-bot' })

    expect(mockSaveFindingThreads).not.toHaveBeenCalled()
  })

  it('logs threads that cannot be saved and carries on', async () => {
    mockSaveFindingThreads.mockRejectedValue(new Error('db down'))
    const logger = { error: vi.fn() }
    const record = createReviewRecord(RUN, { repoFullName: 'acme/shop', logger })

    await record.pullRequest({ number: 12 })

    await expect(
      record.threads({ readAt: START, threads: [] }, { reviewerLogin: 'soporti-bot' })
    ).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the threads of review ${RUN.id}:`,
      expect.any(Error)
    )
  })

  it('saves the threads the review resolved as fixed with the commit it checked', async () => {
    const threads = [{ ref: 'T1', id: 'PRRT_one', commentId: 4224005529, body: 'Crashes on empty.' }]

    await createReviewRecord(RUN).checkedFixes(threads, { headSha: HEAD_SHA })

    expect(mockSaveCheckedFixes).toHaveBeenCalledTimes(1)
    expect(mockSaveCheckedFixes).toHaveBeenCalledWith(threads, { headSha: HEAD_SHA })
  })

  it('saves no fixed threads without a stored review', async () => {
    const threads = [{ ref: 'T1', id: 'PRRT_one', commentId: 4224005529, body: 'Crashes on empty.' }]

    await createReviewRecord(null).checkedFixes(threads, { headSha: HEAD_SHA })

    expect(mockSaveCheckedFixes).not.toHaveBeenCalled()
  })

  it('logs fixed threads that cannot be saved and carries on', async () => {
    mockSaveCheckedFixes.mockRejectedValue(new Error('db down'))
    const logger = { error: vi.fn() }
    const threads = [{ ref: 'T1', id: 'PRRT_one', commentId: 4224005529, body: 'Crashes on empty.' }]

    await expect(
      createReviewRecord(RUN, { logger }).checkedFixes(threads, { headSha: HEAD_SHA })
    ).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the fixed findings of review ${RUN.id}:`,
      expect.any(Error)
    )
  })

  it('redacts secrets from the summary before storing it', async () => {
    await createReviewRecord(RUN).done({ summary: 'Reads ghp_abcdefghijklmnopqrstuvwxyz0123 from the env.' })

    expect(mockUpdateRunningReview).not.toHaveBeenCalled()
    expect(mockCompleteRunningReview).toHaveBeenCalledTimes(1)
    expect(lastWrite().summary).toBe('Reads [redacted] from the env.')
  })

  it.each([
    ['the turn limit', 'finding', Object.assign(new Error('turns'), { code: REVIEW_TURN_LIMIT_ERROR }), 'turn_limit'],
    [
      'GitHub not answering',
      'reading',
      Object.assign(new Error('Bad gateway'), { name: 'HttpError' }),
      'github_unavailable',
    ],
    ['the model not answering while it looks for problems', 'finding', new Error('overloaded'), 'model_unavailable'],
    ['the model not answering while it checks them', 'checking', new Error('overloaded'), 'model_unavailable'],
    [
      'an answer without the expected output',
      'finding',
      Object.assign(new Error('no output'), { code: REVIEW_OUTPUT_ERROR }),
      'other',
    ],
    ['anything else', 'code', new Error('ENOSPC'), 'other'],
  ])('records a failure from %s with the step it failed on', async (_label, step, err, reason) => {
    const record = createReviewRecord(RUN)

    record.step(step)
    await record.fail(err)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(1)
    expect(lastWrite()).toMatchObject({ status: 'failed', reason, step })
  })

  it('records a cancelled review with its reason', async () => {
    await createReviewRecord(RUN).cancel('pr_closed')

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(1)
    expect(lastWrite()).toMatchObject({ status: 'cancelled', reason: 'pr_closed', finishedAt: START })
  })

  it('saves the posting step once the progress before it has landed, and says the review still runs', async () => {
    mockUpdateRunningReview.mockResolvedValue(true)
    const record = createReviewRecord(RUN)

    record.step('checking')
    await vi.advanceTimersByTimeAsync(0)
    record.checkDone()

    expect(await record.startPosting()).toBe(true)

    const steps = writes().map(fields => fields.step)

    expect(steps).toEqual(['checking', 'posting', 'posting'])
    expect(lastWrite().steps.map(entry => entry.name)).toEqual(['checking', 'posting'])
  })

  it('writes no progress after the posting step, so nothing can put an earlier step back', async () => {
    mockUpdateRunningReview.mockResolvedValue(true)
    const record = createReviewRecord(RUN)

    record.step('checking')
    await record.startPosting()
    const before = mockUpdateRunningReview.mock.calls.length
    record.addUsage({ modelId: MODEL_ID, usage: usage(10, 5) })
    await vi.advanceTimersByTimeAsync(5000)

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(before)
    expect(mockUpdateRunningReview.mock.calls.at(-1)).toEqual([RUN, expect.objectContaining({ step: 'posting' })])
  })

  it('says the review no longer runs when it was cancelled before it could start posting', async () => {
    mockUpdateRunningReview.mockResolvedValue(false)

    expect(await createReviewRecord(RUN).startPosting()).toBe(false)
  })

  it('keeps posting and logs when the posting step cannot be saved', async () => {
    const logger = { error: vi.fn() }
    mockUpdateRunningReview.mockRejectedValue(new Error('db down'))

    expect(await createReviewRecord(RUN, { logger }).startPosting()).toBe(true)
    expect(logger.error).toHaveBeenCalledWith(
      '[review] Failed to save the posting step of review 40:',
      expect.any(Error)
    )
  })

  it('posts a job queued before reviews were recorded without writing anything', async () => {
    expect(await createReviewRecord(null).startPosting()).toBe(true)
    expect(mockUpdateRunningReview).not.toHaveBeenCalled()
  })

  it('stops writing once abandoned and never touches the state', async () => {
    const record = createReviewRecord(RUN)

    record.step('finding')
    record.abandon()
    record.checkDone()
    await vi.advanceTimersByTimeAsync(5000)

    expect(mockUpdateRunningReview).not.toHaveBeenCalled()
  })

  it('writes nothing without a stored review', async () => {
    const record = createReviewRecord(null)

    record.step('code')
    await vi.advanceTimersByTimeAsync(PROGRESS_INTERVAL_MS)
    await record.done({ headSha: HEAD_SHA })

    expect(mockUpdateRunningReview).not.toHaveBeenCalled()
  })

  it('logs a failed progress write and keeps writing the next ones', async () => {
    const logger = { error: vi.fn() }
    const record = createReviewRecord(RUN, { logger })

    mockUpdateRunningReview.mockRejectedValueOnce(new Error('db down'))

    record.step('code')
    await vi.advanceTimersByTimeAsync(0)
    record.step('reading')
    await vi.advanceTimersByTimeAsync(PROGRESS_INTERVAL_MS)

    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the progress of review ${RUN.id}:`,
      expect.any(Error)
    )
    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(2)
    expect(lastWrite().step).toBe('reading')
  })

  it('logs a failed final write instead of throwing', async () => {
    const logger = { error: vi.fn() }

    mockUpdateRunningReview.mockRejectedValue(new Error('db down'))

    await expect(createReviewRecord(RUN, { logger }).fail(new Error('boom'))).resolves.toBe(true)

    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(`[review] Failed to save the end of review ${RUN.id}:`, expect.any(Error))
  })

  it('says whether a failed review was still running, so a cancelled one is not reported as failed', async () => {
    mockUpdateRunningReview.mockResolvedValueOnce(true).mockResolvedValueOnce(false)

    expect(await createReviewRecord(RUN).fail(new Error('boom'))).toBe(true)
    expect(await createReviewRecord(RUN).fail(new Error('boom'))).toBe(false)
  })

  it('saves the findings it is handed for the running attempt', async () => {
    const rows = [{ title: 'The total ignores the discount.', placement: 'thread' }]

    await createReviewRecord(RUN).findings(async () => rows)

    expect(mockSaveReviewFindings).toHaveBeenCalledTimes(1)
    expect(mockSaveReviewFindings).toHaveBeenCalledWith(RUN, rows)
  })

  it('logs findings that cannot be described or saved instead of throwing', async () => {
    const logger = { error: vi.fn() }
    const record = createReviewRecord(RUN, { logger })

    await expect(
      record.findings(() => {
        throw new Error('bad outcome')
      })
    ).resolves.toBeUndefined()
    mockSaveReviewFindings.mockRejectedValueOnce(new Error('db down'))
    await expect(record.findings(() => [])).resolves.toBeUndefined()

    expect(logger.error).toHaveBeenCalledTimes(2)
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the findings of review ${RUN.id}:`,
      expect.objectContaining({ message: 'bad outcome' })
    )
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the findings of review ${RUN.id}:`,
      expect.objectContaining({ message: 'db down' })
    )
  })

  it('never describes the findings of a review it does not store', async () => {
    const describeRows = vi.fn(() => [])

    await createReviewRecord(null).findings(describeRows)

    expect(describeRows).not.toHaveBeenCalled()
    expect(mockSaveReviewFindings).not.toHaveBeenCalled()
  })
})

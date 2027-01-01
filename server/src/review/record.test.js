import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockUpdateRunningReview = vi.fn()
vi.mock('../db/pr-reviews.js', () => ({ updateRunningReview: mockUpdateRunningReview }))

const { createReviewRecord } = await import('./record.js')

const RUN = { id: 40, attempt: 2 }
const NOW = new Date('2026-12-31T10:00:00Z')

describe('createReviewRecord', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    mockUpdateRunningReview.mockResolvedValue(undefined)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('records a finished review as done with its result and when it ended', async () => {
    await createReviewRecord(RUN).done({ headSha: 'b71e04d' })

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(1)
    expect(mockUpdateRunningReview).toHaveBeenCalledWith(RUN, { headSha: 'b71e04d', status: 'done', finishedAt: NOW })
  })

  it('records a failed review with a known cause', async () => {
    await createReviewRecord(RUN).fail()

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(1)
    expect(mockUpdateRunningReview).toHaveBeenCalledWith(RUN, { status: 'failed', reason: 'other', finishedAt: NOW })
  })

  it('records a cancelled review with its reason', async () => {
    await createReviewRecord(RUN).cancel('pr_closed')

    expect(mockUpdateRunningReview).toHaveBeenCalledTimes(1)
    expect(mockUpdateRunningReview).toHaveBeenCalledWith(RUN, {
      status: 'cancelled',
      reason: 'pr_closed',
      finishedAt: NOW,
    })
  })

  it('writes nothing without a stored review', async () => {
    await createReviewRecord(null).done({ headSha: 'b71e04d' })

    expect(mockUpdateRunningReview).not.toHaveBeenCalled()
  })

  it('logs a failed write instead of throwing', async () => {
    mockUpdateRunningReview.mockRejectedValue(new Error('db down'))
    const logger = { error: vi.fn() }

    await expect(createReviewRecord(RUN, { logger }).fail()).resolves.toBeUndefined()

    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith('[review] Failed to save how review 40 ended:', expect.any(Error))
  })
})

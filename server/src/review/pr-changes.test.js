import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockCompareCommits = vi.fn()
const mockUpdateStoredPullRequest = vi.fn()
const mockFindLastReviewedSha = vi.fn()
const mockSaveCommitsSinceReview = vi.fn()
const mockDropWaitingReviewJobs = vi.fn()
const mockReadFindingThreads = vi.fn()

vi.mock('../github/client.js', () => ({ compareCommits: mockCompareCommits }))
vi.mock('../db/pr-reviews.js', () => ({
  updateStoredPullRequest: mockUpdateStoredPullRequest,
  findLastReviewedSha: mockFindLastReviewedSha,
  saveCommitsSinceReview: mockSaveCommitsSinceReview,
}))
vi.mock('../db/review-jobs.js', () => ({ dropWaitingReviewJobs: mockDropWaitingReviewJobs }))
vi.mock('./thread-reading.js', () => ({ readFindingThreads: mockReadFindingThreads }))

const { countCommitsSince, recordPullRequestChange } = await import('./pr-changes.js')

const PR = {
  number: 12,
  state: 'open',
  title: 'Keep the cart scroll',
  head: { ref: 'fix/cart-scroll', sha: 'c0ffee1' },
}

function change(action, pr = PR) {
  return { action, repoFullName: 'acme/shop', pr }
}

describe('countCommitsSince', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCompareCommits.mockResolvedValue({ status: 'ahead', aheadBy: 1, files: [], mergeBaseSha: 'b71e04d' })
  })

  it('compares the reviewed commit with the head and saves the count', async () => {
    await countCommitsSince('acme/shop', { pullRequestId: 5, reviewedSha: 'b71e04d', headSha: 'c0ffee1' })

    expect(mockCompareCommits).toHaveBeenCalledTimes(1)
    expect(mockCompareCommits).toHaveBeenCalledWith('acme/shop', 'b71e04d', 'c0ffee1')
    expect(mockSaveCommitsSinceReview).toHaveBeenCalledTimes(1)
    expect(mockSaveCommitsSinceReview).toHaveBeenCalledWith(
      { pullRequestId: 5, reviewedSha: 'b71e04d', headSha: 'c0ffee1' },
      {
        status: 'ahead',
        aheadBy: 1,
        files: [],
        mergeBaseSha: 'b71e04d',
      }
    )
  })
})

describe('recordPullRequestChange', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'open' })
    mockFindLastReviewedSha.mockResolvedValue('b71e04d')
    mockCompareCommits.mockResolvedValue({ status: 'ahead', aheadBy: 2, files: [], mergeBaseSha: 'b71e04d' })
  })

  it('updates a stored PR that was merged and takes its waiting reviews out of the queue', async () => {
    const merged = { ...PR, state: 'closed', merged_at: '2026-12-31T09:30:00Z' }
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'merged' })

    await recordPullRequestChange(change('closed', merged))

    expect(mockUpdateStoredPullRequest).toHaveBeenCalledTimes(1)
    expect(mockUpdateStoredPullRequest).toHaveBeenCalledWith('acme/shop', merged)
    expect(mockDropWaitingReviewJobs).toHaveBeenCalledTimes(1)
    expect(mockDropWaitingReviewJobs).toHaveBeenCalledWith('acme/shop#12')
    expect(mockCompareCommits).not.toHaveBeenCalled()
  })

  it('still takes the waiting reviews out of the queue when a late close delivery finds the PR already closed', async () => {
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'closed' })

    await recordPullRequestChange(change('closed', { ...PR, state: 'closed', updated_at: '2026-12-31T09:00:00Z' }))

    expect(mockDropWaitingReviewJobs).toHaveBeenCalledTimes(1)
    expect(mockDropWaitingReviewJobs).toHaveBeenCalledWith('acme/shop#12')
  })

  it('keeps the waiting reviews of a PR that was reopened after a late close delivery', async () => {
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'open' })

    await recordPullRequestChange(change('closed', { ...PR, state: 'closed', updated_at: '2026-12-31T09:00:00Z' }))

    expect(mockUpdateStoredPullRequest).toHaveBeenCalledTimes(1)
    expect(mockDropWaitingReviewJobs).not.toHaveBeenCalled()
  })

  it('reads the threads of a closed PR one last time in the background, without making the delivery wait', async () => {
    let finishRead
    mockReadFindingThreads.mockReturnValue(new Promise(resolve => (finishRead = resolve)))
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'merged' })

    await recordPullRequestChange(change('closed', { ...PR, state: 'closed' }), { reviewerLogin: 'soporti-bot' })

    expect(mockReadFindingThreads).toHaveBeenCalledTimes(1)
    expect(mockReadFindingThreads).toHaveBeenCalledWith(
      { id: 5, repoFullName: 'acme/shop', prNumber: 12 },
      { reviewerLogin: 'soporti-bot' }
    )
    finishRead()
  })

  it('logs a last read that fails and leaves it to the next thread watch', async () => {
    const logger = { warn: vi.fn(), error: vi.fn() }
    mockReadFindingThreads.mockRejectedValue(new Error('GitHub is down'))
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'closed' })

    await recordPullRequestChange(change('closed', { ...PR, state: 'closed' }), {
      logger,
      reviewerLogin: 'soporti-bot',
    })
    await new Promise(resolve => setImmediate(resolve))

    expect(logger.error).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalledWith(
      '[review] Could not read the threads of the closed acme/shop#12 (GitHub is down); the next thread watch reads them'
    )
  })

  it('leaves the last read of a closed PR to the thread watch while the reviewer login is unknown', async () => {
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'closed' })

    await recordPullRequestChange(change('closed', { ...PR, state: 'closed' }))

    expect(mockDropWaitingReviewJobs).toHaveBeenCalledTimes(1)
    expect(mockReadFindingThreads).not.toHaveBeenCalled()
  })

  it('reads no threads of a PR that was reopened after a late close delivery', async () => {
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'open' })

    await recordPullRequestChange(change('closed', { ...PR, state: 'closed' }), { reviewerLogin: 'soporti-bot' })

    expect(mockReadFindingThreads).not.toHaveBeenCalled()
  })

  it('does nothing else for a PR Soporti never reviewed', async () => {
    mockUpdateStoredPullRequest.mockResolvedValue(null)

    await recordPullRequestChange(change('closed'))
    await recordPullRequestChange(change('synchronize'))

    expect(mockDropWaitingReviewJobs).not.toHaveBeenCalled()
    expect(mockFindLastReviewedSha).not.toHaveBeenCalled()
    expect(mockCompareCommits).not.toHaveBeenCalled()
  })

  it('counts the commits pushed since the last review of a stored PR', async () => {
    await recordPullRequestChange(change('synchronize'))

    expect(mockFindLastReviewedSha).toHaveBeenCalledTimes(1)
    expect(mockFindLastReviewedSha).toHaveBeenCalledWith(5)
    expect(mockCompareCommits).toHaveBeenCalledTimes(1)
    expect(mockCompareCommits).toHaveBeenCalledWith('acme/shop', 'b71e04d', 'c0ffee1')
    expect(mockSaveCommitsSinceReview).toHaveBeenCalledTimes(1)
    expect(mockSaveCommitsSinceReview).toHaveBeenCalledWith(
      { pullRequestId: 5, reviewedSha: 'b71e04d', headSha: 'c0ffee1' },
      {
        status: 'ahead',
        aheadBy: 2,
        files: [],
        mergeBaseSha: 'b71e04d',
      }
    )
    expect(mockDropWaitingReviewJobs).not.toHaveBeenCalled()
  })

  it('counts nothing for a push to a PR that has no done review yet', async () => {
    mockFindLastReviewedSha.mockResolvedValue(null)

    await recordPullRequestChange(change('synchronize'))

    expect(mockCompareCommits).not.toHaveBeenCalled()
    expect(mockSaveCommitsSinceReview).not.toHaveBeenCalled()
  })

  it('only updates the PR when it is reopened or its title changes', async () => {
    await recordPullRequestChange(change('reopened'))
    await recordPullRequestChange(change('edited', { ...PR, title: 'Keep the cart scroll on resize' }))

    expect(mockUpdateStoredPullRequest).toHaveBeenCalledTimes(2)
    expect(mockUpdateStoredPullRequest).toHaveBeenNthCalledWith(1, 'acme/shop', PR)
    expect(mockUpdateStoredPullRequest).toHaveBeenLastCalledWith('acme/shop', {
      ...PR,
      title: 'Keep the cart scroll on resize',
    })
    expect(mockDropWaitingReviewJobs).not.toHaveBeenCalled()
    expect(mockCompareCommits).not.toHaveBeenCalled()
  })

  it('logs a failure instead of throwing, so the webhook keeps working', async () => {
    mockCompareCommits.mockRejectedValue(Object.assign(new Error('Bad gateway'), { name: 'HttpError' }))
    const logger = { error: vi.fn() }

    await expect(recordPullRequestChange(change('synchronize'), { logger })).resolves.toBeUndefined()

    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      '[review] Failed to save the %s change of %s:',
      'synchronize',
      'acme/shop#12',
      expect.any(Error)
    )
  })
})

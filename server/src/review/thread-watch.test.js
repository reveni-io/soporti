import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockListWatchedPullRequests = vi.fn()
const mockReadFindingThreads = vi.fn()
const mockReadUnreadReplies = vi.fn()

vi.mock('../db/pr-review-threads.js', () => ({ listWatchedPullRequests: mockListWatchedPullRequests }))
vi.mock('./thread-reading.js', () => ({ readFindingThreads: mockReadFindingThreads }))
vi.mock('./reply-reading.js', () => ({ readUnreadReplies: mockReadUnreadReplies }))

const { startThreadWatch, stopThreadWatch, watchFindingThreads } = await import('./thread-watch.js')

const SHOP = { id: 5, repoFullName: 'acme/shop', prNumber: 7 }
const CART = { id: 6, repoFullName: 'acme/shop', prNumber: 8 }
const TEN_MINUTES_MS = 10 * 60 * 1000

function logger() {
  return { log: vi.fn(), warn: vi.fn(), error: vi.fn() }
}

function flush() {
  return new Promise(resolve => setImmediate(resolve))
}

describe('watchFindingThreads', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockListWatchedPullRequests.mockResolvedValue([SHOP, CART])
    mockReadFindingThreads.mockResolvedValue(undefined)
    mockReadUnreadReplies.mockResolvedValue(undefined)
  })

  it('reads the threads of every watched PR, one after another, with the reviewer login', async () => {
    const loadReviewerLogin = vi.fn(async () => 'soporti-bot')

    await watchFindingThreads({ loadReviewerLogin, logger: logger() })

    expect(mockReadFindingThreads.mock.calls).toEqual([
      [SHOP, { reviewerLogin: 'soporti-bot' }],
      [CART, { reviewerLogin: 'soporti-bot' }],
    ])
  })

  it('reads the replies still unread once the threads of the watched PRs are saved', async () => {
    const log = logger()

    await watchFindingThreads({ loadReviewerLogin: async () => 'soporti-bot', logger: log })

    expect(mockReadUnreadReplies).toHaveBeenCalledTimes(1)
    expect(mockReadUnreadReplies).toHaveBeenCalledWith({ logger: log })
    expect(mockReadUnreadReplies.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockReadFindingThreads.mock.invocationCallOrder[1]
    )
  })

  it('reads the unread replies when no PR needs watching', async () => {
    const log = logger()
    mockListWatchedPullRequests.mockResolvedValue([])

    await watchFindingThreads({ loadReviewerLogin: async () => 'soporti-bot', logger: log })

    expect(mockReadUnreadReplies).toHaveBeenCalledTimes(1)
    expect(mockReadUnreadReplies).toHaveBeenCalledWith({ logger: log })
  })

  it('reads the unread replies while the reviewer login is unknown', async () => {
    const log = logger()

    await watchFindingThreads({ loadReviewerLogin: async () => null, logger: log })

    expect(mockReadUnreadReplies).toHaveBeenCalledTimes(1)
    expect(mockReadUnreadReplies).toHaveBeenCalledWith({ logger: log })
  })

  it('reads the unread replies when the watched PRs cannot be listed', async () => {
    const log = logger()
    mockListWatchedPullRequests.mockRejectedValue(new Error('connection refused'))

    await watchFindingThreads({ loadReviewerLogin: async () => 'soporti-bot', logger: log })

    expect(mockReadUnreadReplies).toHaveBeenCalledTimes(1)
    expect(mockReadUnreadReplies).toHaveBeenCalledWith({ logger: log })
  })

  it('reads the threads of the next round while the replies of the last one are still being read', async () => {
    let finishReplies
    mockListWatchedPullRequests.mockResolvedValue([SHOP])
    mockReadUnreadReplies.mockImplementationOnce(() => new Promise(resolve => (finishReplies = resolve)))
    const options = { loadReviewerLogin: async () => 'soporti-bot', logger: logger() }

    const first = watchFindingThreads(options)
    await vi.waitFor(() => expect(finishReplies).toBeDefined())
    await watchFindingThreads(options)
    finishReplies()
    await first

    expect(mockReadFindingThreads).toHaveBeenCalledTimes(2)
    expect(mockReadFindingThreads.mock.calls).toEqual([
      [SHOP, { reviewerLogin: 'soporti-bot' }],
      [SHOP, { reviewerLogin: 'soporti-bot' }],
    ])
  })

  it('goes on with the next PR when GitHub fails on one, and reads that one again on the next round', async () => {
    const log = logger()
    const failure = new Error('GitHub is down')
    mockReadFindingThreads.mockRejectedValueOnce(failure)

    await watchFindingThreads({ loadReviewerLogin: async () => 'soporti-bot', logger: log })
    await watchFindingThreads({ loadReviewerLogin: async () => 'soporti-bot', logger: log })

    expect(mockReadFindingThreads.mock.calls.map(([pull]) => pull.prNumber)).toEqual([7, 8, 7, 8])
    expect(log.error).toHaveBeenCalledTimes(1)
    expect(log.error).toHaveBeenCalledWith('[review] Could not read the threads of acme/shop#7:', failure)
  })

  it('reads nothing while the reviewer login is unknown, so a comment of Soporti never counts as a reply', async () => {
    const log = logger()

    await watchFindingThreads({ loadReviewerLogin: async () => null, logger: log })

    expect(mockReadFindingThreads).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalledWith(
      '[review] Reviewer login unknown; reading the finding threads on the next round'
    )
  })

  it('does not resolve the reviewer login when no PR needs watching', async () => {
    const loadReviewerLogin = vi.fn()
    mockListWatchedPullRequests.mockResolvedValue([])

    await watchFindingThreads({ loadReviewerLogin, logger: logger() })

    expect(loadReviewerLogin).not.toHaveBeenCalled()
    expect(mockReadFindingThreads).not.toHaveBeenCalled()
  })

  it('logs a round that cannot list the watched PRs instead of throwing', async () => {
    const log = logger()
    const failure = new Error('connection refused')
    mockListWatchedPullRequests.mockRejectedValue(failure)

    await expect(
      watchFindingThreads({ loadReviewerLogin: async () => 'soporti-bot', logger: log })
    ).resolves.toBeUndefined()

    expect(log.error).toHaveBeenCalledWith('[review] Failed to watch the finding threads:', failure)
  })

  it('never runs two rounds at once', async () => {
    let finishRead
    mockListWatchedPullRequests.mockResolvedValue([SHOP])
    mockReadFindingThreads.mockImplementation(() => new Promise(resolve => (finishRead = resolve)))
    const options = { loadReviewerLogin: async () => 'soporti-bot', logger: logger() }

    const first = watchFindingThreads(options)
    await flush()
    await watchFindingThreads(options)
    finishRead()
    await first

    expect(mockListWatchedPullRequests).toHaveBeenCalledTimes(1)
    expect(mockListWatchedPullRequests).toHaveBeenCalledWith()
    expect(mockReadFindingThreads).toHaveBeenCalledTimes(1)
    expect(mockReadFindingThreads).toHaveBeenCalledWith(SHOP, { reviewerLogin: 'soporti-bot' })
  })
})

describe('startThreadWatch', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    mockListWatchedPullRequests.mockResolvedValue([SHOP])
    mockReadFindingThreads.mockResolvedValue(undefined)
    mockReadUnreadReplies.mockResolvedValue(undefined)
  })

  afterEach(() => {
    stopThreadWatch()
    vi.useRealTimers()
  })

  it('runs a first round as soon as it starts, so a restart after every deploy never skips it, then one every 10 minutes', async () => {
    const options = { loadReviewerLogin: async () => 'soporti-bot', logger: logger() }

    startThreadWatch(options)
    startThreadWatch(options)
    await flush()

    expect(mockListWatchedPullRequests).toHaveBeenCalledTimes(1)
    expect(mockReadFindingThreads.mock.calls).toEqual([[SHOP, { reviewerLogin: 'soporti-bot' }]])

    vi.advanceTimersByTime(TEN_MINUTES_MS)
    await flush()

    expect(mockListWatchedPullRequests).toHaveBeenCalledTimes(2)
    expect(mockReadFindingThreads.mock.calls).toEqual([
      [SHOP, { reviewerLogin: 'soporti-bot' }],
      [SHOP, { reviewerLogin: 'soporti-bot' }],
    ])
  })

  it('stops watching once stopped', async () => {
    startThreadWatch({ loadReviewerLogin: async () => 'soporti-bot', logger: logger() })
    await flush()
    stopThreadWatch()

    vi.advanceTimersByTime(TEN_MINUTES_MS)
    await flush()

    expect(mockListWatchedPullRequests).toHaveBeenCalledTimes(1)
    expect(mockReadFindingThreads.mock.calls).toEqual([[SHOP, { reviewerLogin: 'soporti-bot' }]])
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const store = new Map()

vi.mock('../db/app-config.js', () => ({
  getConfigValue: vi.fn(async key => structuredClone(store.get(key) ?? null)),
  setConfigValue: vi.fn(async (key, value) => store.set(key, structuredClone(value))),
}))
vi.mock('../github/client.js', () => ({
  getPullRequest: vi.fn(),
  getRateLimits: vi.fn(),
  searchReviewedPullRequests: vi.fn(),
}))
vi.mock('../github/settings.js', () => ({ getGithubToken: vi.fn() }))
vi.mock('./recovered-pull-request.js', () => ({ recoverPullRequest: vi.fn() }))

const { getConfigValue } = await import('../db/app-config.js')
const { getPullRequest, getRateLimits, searchReviewedPullRequests } = await import('../github/client.js')
const { getGithubToken } = await import('../github/settings.js')
const { recoverPullRequest } = await import('./recovered-pull-request.js')
const { startReviewRecovery, stopReviewRecovery } = await import('./review-recovery.js')

const NOW = new Date('2026-12-20T12:00:00Z')
const PROGRESS_KEY = 'pr_review_recovery'
const FULL = [
  { remaining: 4800, reset: 0 },
  { remaining: 4900, reset: 0 },
]
const SAVED = { deferred: false, reviews: 2, completed: 0, findings: 3, skippedReviews: 0, skippedFindings: 1 }

const logger = { log: vi.fn(), error: vi.fn() }
const loadReviewerLogin = vi.fn()

function pull(number, repoFullName = 'acme/shop') {
  return { repoFullName, pullRequest: { number, title: `PR ${number}` } }
}

function byWindow(windows) {
  return async (_login, { from }) => ({ total: 0, pullRequests: windows[from.toISOString()] ?? [] })
}

function recoveredNumbers() {
  return recoverPullRequest.mock.calls.map(([target]) => target.pullRequest.number)
}

function progress() {
  return store.get(PROGRESS_KEY) ?? null
}

async function runToEnd() {
  const running = startReviewRecovery({ loadReviewerLogin, logger })

  await vi.runAllTimersAsync()
  await running
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  vi.clearAllMocks()
  store.clear()
  getGithubToken.mockResolvedValue('token')
  loadReviewerLogin.mockResolvedValue('soporti-bot')
  getRateLimits.mockResolvedValue(FULL)
  recoverPullRequest.mockResolvedValue(SAVED)
  searchReviewedPullRequests.mockImplementation(byWindow({}))
})

afterEach(() => {
  stopReviewRecovery()
  vi.useRealTimers()
})

describe('startReviewRecovery', () => {
  it('searches week by week from december 1, with the last week open, recovers each pull request once and never runs again', async () => {
    searchReviewedPullRequests.mockImplementation(
      byWindow({
        '2026-12-01T00:00:00.000Z': [pull(1), pull(2)],
        '2026-12-08T00:00:00.000Z': [pull(2), pull(3, 'acme/api')],
        '2026-12-15T00:00:00.000Z': [pull(4)],
      })
    )

    await runToEnd()

    expect(searchReviewedPullRequests.mock.calls).toEqual([
      ['soporti-bot', { from: new Date('2026-12-01T00:00:00Z'), to: new Date('2026-12-08T00:00:00Z') }],
      ['soporti-bot', { from: new Date('2026-12-08T00:00:00Z'), to: new Date('2026-12-15T00:00:00Z') }],
      ['soporti-bot', { from: new Date('2026-12-15T00:00:00Z'), to: null }],
    ])
    expect(recoveredNumbers()).toEqual([1, 2, 3, 4])
    expect(recoverPullRequest).toHaveBeenCalledWith(pull(1), {
      reviewerLogin: 'soporti-bot',
      since: new Date('2026-12-01T00:00:00Z'),
      until: NOW,
      logger,
    })
    expect(progress()).toMatchObject({ cutoff: NOW.toISOString(), finishedAt: expect.any(String) })
    expect(logger.log).toHaveBeenLastCalledWith(
      '[review] Recovered the reviews published from 2026-12-01T00:00:00.000Z to 2026-12-20T12:00:00.000Z: 4 pull request(s), 8 review(s) saved and 0 completed, 12 finding(s) in threads; skipped 0 pull request(s), 0 review(s) and 4 finding(s)'
    )

    stopReviewRecovery()
    vi.clearAllMocks()
    await runToEnd()

    expect(searchReviewedPullRequests).not.toHaveBeenCalled()
    expect(recoverPullRequest).not.toHaveBeenCalled()
  })

  it('counts a pull request whose saved reviews it only completed, and not one it had nothing to add to', async () => {
    searchReviewedPullRequests.mockImplementation(byWindow({ '2026-12-15T00:00:00.000Z': [pull(1), pull(2)] }))
    recoverPullRequest
      .mockResolvedValueOnce({ ...SAVED, reviews: 0, completed: 1, findings: 2 })
      .mockResolvedValueOnce({ ...SAVED, reviews: 0, findings: 0 })

    await runToEnd()

    expect(progress().counts).toMatchObject({ pullRequests: 1, reviews: 0, completed: 1, findings: 2 })
  })

  it('splits a window with more results than github serves into halves', async () => {
    vi.setSystemTime(new Date('2026-12-05T00:00:00Z'))
    searchReviewedPullRequests
      .mockResolvedValueOnce({ total: 1500, pullRequests: null })
      .mockResolvedValueOnce({ total: 700, pullRequests: [pull(1)] })
      .mockResolvedValueOnce({ total: 800, pullRequests: [pull(2)] })

    await runToEnd()

    const windows = searchReviewedPullRequests.mock.calls.map(([, window]) => window)
    const middle = windows[1].to

    expect(windows).toEqual([
      { from: new Date('2026-12-01T00:00:00Z'), to: null },
      { from: new Date('2026-12-01T00:00:00Z'), to: middle },
      { from: middle, to: null },
    ])
    expect(Math.abs(middle - new Date('2026-12-03T00:00:00Z'))).toBeLessThan(60_000)
    expect(recoveredNumbers()).toEqual([1, 2])
  })

  it('goes on after a deploy from the pull request where it stopped, with the same cutoff, repeating nothing', async () => {
    searchReviewedPullRequests.mockImplementation(
      byWindow({ '2026-12-01T00:00:00.000Z': [pull(1), pull(2), pull(3)], '2026-12-15T00:00:00.000Z': [pull(4)] })
    )
    recoverPullRequest.mockImplementation(async target => {
      if (target.pullRequest.number === 2) stopReviewRecovery()

      return SAVED
    })

    await runToEnd()

    expect(recoveredNumbers()).toEqual([1, 2])
    expect(progress()).toMatchObject({ done: ['acme/shop#1', 'acme/shop#2'], finishedAt: null })

    vi.setSystemTime(new Date('2026-12-21T08:00:00Z'))
    await runToEnd()

    expect(recoveredNumbers()).toEqual([1, 2, 3, 4])
    expect(recoverPullRequest.mock.calls.at(-1)[1].until).toEqual(NOW)
    expect(progress()).toMatchObject({ cutoff: NOW.toISOString(), finishedAt: expect.any(String) })
    expect(progress().counts).toMatchObject({ pullRequests: 4, reviews: 8 })
  })

  it('comes back to a pull request that had a review unfinished once the rest is done', async () => {
    searchReviewedPullRequests.mockImplementation(byWindow({ '2026-12-15T00:00:00.000Z': [pull(1), pull(2)] }))
    recoverPullRequest.mockResolvedValueOnce({ ...SAVED, deferred: true })
    getPullRequest.mockResolvedValue({ number: 1, title: 'PR 1, now' })

    await runToEnd()

    expect(recoveredNumbers()).toEqual([1, 2, 1])
    expect(getPullRequest).toHaveBeenCalledWith('acme/shop', 1)
    expect(recoverPullRequest.mock.calls[2][0]).toEqual({
      repoFullName: 'acme/shop',
      pullRequest: { number: 1, title: 'PR 1, now' },
    })
    expect(progress()).toMatchObject({ deferred: [], counts: { pullRequests: 2 } })
  })

  it('keeps a deferred pull request deferred when reading it again fails, and recovers it on the next try', async () => {
    searchReviewedPullRequests.mockImplementation(byWindow({ '2026-12-15T00:00:00.000Z': [pull(1)] }))
    recoverPullRequest.mockResolvedValueOnce({ ...SAVED, deferred: true })
    getPullRequest.mockRejectedValueOnce(new Error('socket hang up')).mockResolvedValue({ number: 1, title: 'PR 1' })

    const running = startReviewRecovery({ loadReviewerLogin, logger })
    await vi.advanceTimersByTimeAsync(11 * 60_000)

    expect(getPullRequest).toHaveBeenCalledTimes(1)
    expect(getPullRequest).toHaveBeenCalledWith('acme/shop', 1)
    expect(progress()).toMatchObject({ deferred: ['acme/shop#1'], failures: { 'acme/shop#1': 1 }, finishedAt: null })

    await vi.runAllTimersAsync()
    await running

    expect(recoveredNumbers()).toEqual([1, 1])
    expect(progress()).toMatchObject({
      deferred: [],
      failures: {},
      counts: { pullRequests: 1, skippedPullRequests: 0 },
      finishedAt: expect.any(String),
    })
  })

  it('gives up on a pull request whose review never finishes and counts it as skipped', async () => {
    searchReviewedPullRequests.mockImplementation(byWindow({ '2026-12-15T00:00:00.000Z': [pull(1)] }))
    recoverPullRequest.mockResolvedValue({ deferred: true })
    getPullRequest.mockResolvedValue({ number: 1 })

    await runToEnd()

    expect(logger.error).toHaveBeenCalledWith('[review] Skipped acme/shop#1 in the recovery: a review never finished')
    expect(getPullRequest).toHaveBeenLastCalledWith('acme/shop', 1)
    expect(progress()).toMatchObject({
      deferred: [],
      counts: { skippedPullRequests: 1 },
      finishedAt: expect.any(String),
    })
  })

  it('tries again later from where it was when github or the network fails, without finishing', async () => {
    searchReviewedPullRequests.mockImplementation(byWindow({ '2026-12-15T00:00:00.000Z': [pull(1), pull(2)] }))
    recoverPullRequest.mockResolvedValueOnce(SAVED).mockRejectedValueOnce(new Error('socket hang up'))

    const running = startReviewRecovery({ loadReviewerLogin, logger })
    await vi.advanceTimersByTimeAsync(60_000)

    expect(recoveredNumbers()).toEqual([1, 2])
    expect(progress()).toMatchObject({ done: ['acme/shop#1'], finishedAt: null })
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      '[review] The recovery of the published reviews stopped; trying again in 10 minutes:',
      expect.any(Error)
    )

    await vi.runAllTimersAsync()
    await running

    expect(recoveredNumbers()).toEqual([1, 2, 2])
    expect(progress()).toMatchObject({ finishedAt: expect.any(String), counts: { pullRequests: 2 } })
  })

  it('does not hold against a pull request the failures that happen while github cannot be reached', async () => {
    const offline = Object.assign(new Error('getaddrinfo EAI_AGAIN api.github.com'), { code: 'EAI_AGAIN' })
    searchReviewedPullRequests.mockImplementation(byWindow({ '2026-12-15T00:00:00.000Z': [pull(1)] }))
    recoverPullRequest
      .mockRejectedValueOnce(offline)
      .mockRejectedValueOnce(offline)
      .mockRejectedValueOnce(offline)
      .mockResolvedValue(SAVED)
    for (let attempt = 0; attempt < 3; attempt += 1)
      getRateLimits.mockResolvedValueOnce(FULL).mockResolvedValueOnce(FULL).mockRejectedValueOnce(offline)

    await runToEnd()

    expect(recoveredNumbers()).toEqual([1, 1, 1, 1])
    expect(progress()).toMatchObject({ failures: {}, counts: { pullRequests: 1, skippedPullRequests: 0 } })
  })

  it('skips and counts a pull request github no longer serves, and one that fails every time', async () => {
    searchReviewedPullRequests.mockImplementation(byWindow({ '2026-12-15T00:00:00.000Z': [pull(1), pull(2)] }))
    recoverPullRequest.mockImplementation(async target => {
      if (target.pullRequest.number === 1) throw Object.assign(new Error('Not Found'), { status: 404 })

      throw new Error('deadlock detected')
    })

    await runToEnd()

    expect(recoveredNumbers()).toEqual([1, 2, 2, 2])
    expect(progress()).toMatchObject({ counts: { skippedPullRequests: 2, pullRequests: 0 } })
  })

  it('waits for the github limit to renew when little is left for the reviews', async () => {
    const resetAt = NOW.getTime() + 30 * 60_000
    getRateLimits.mockResolvedValueOnce([{ remaining: 300, reset: resetAt / 1000 }, FULL[1]])
    searchReviewedPullRequests.mockImplementation(byWindow({ '2026-12-15T00:00:00.000Z': [pull(1)] }))

    const running = startReviewRecovery({ loadReviewerLogin, logger })
    await vi.advanceTimersByTimeAsync(29 * 60_000)

    expect(searchReviewedPullRequests).not.toHaveBeenCalled()

    await vi.runAllTimersAsync()
    await running

    expect(recoveredNumbers()).toEqual([1])
  })

  it('does not run without github configured or without the reviewer login, nor counts as finished', async () => {
    getGithubToken.mockResolvedValue(null)

    startReviewRecovery({ loadReviewerLogin, logger })
    await vi.advanceTimersByTimeAsync(60_000)

    expect(loadReviewerLogin).not.toHaveBeenCalled()

    getGithubToken.mockResolvedValue('token')
    loadReviewerLogin.mockResolvedValue(null)
    await vi.advanceTimersByTimeAsync(10 * 60_000)

    expect(loadReviewerLogin).toHaveBeenCalledTimes(1)
    expect(searchReviewedPullRequests).not.toHaveBeenCalled()
    expect(store.has(PROGRESS_KEY)).toBe(false)
  })

  it('never lets a failure escape', async () => {
    getConfigValue.mockRejectedValueOnce(new Error('database unavailable'))

    const running = startReviewRecovery({ loadReviewerLogin, logger })
    await vi.advanceTimersByTimeAsync(60_000)

    expect(logger.error).toHaveBeenCalledWith(
      '[review] The recovery of the published reviews stopped; trying again in 10 minutes:',
      expect.any(Error)
    )

    stopReviewRecovery()
    await expect(running).resolves.toBeUndefined()
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const listReviewActivity = vi.fn()
const listReviewedPullRequests = vi.fn()
const findReview = vi.fn()
const findReviewedPullRequest = vi.fn()
const findPullRequest = vi.fn()
const getWebhookSecret = vi.fn()
const cancelReviewJob = vi.fn()
const moveReviewJobUp = vi.fn()
const saveReviewJob = vi.fn()
const getLangfuseConfig = vi.fn()
const findNeedsAttention = vi.fn()
const countNeedsAttention = vi.fn()
const dismissAttention = vi.fn()

vi.mock('../db/pr-review-list.js', () => ({ listReviewActivity, listReviewedPullRequests, findReview }))
vi.mock('../db/pr-review-attention.js', () => ({ countNeedsAttention, dismissAttention, findNeedsAttention }))
vi.mock('../db/pr-review-pull-request.js', () => ({ findPullRequest, findReviewedPullRequest }))
vi.mock('../db/review-jobs.js', () => ({ cancelReviewJob, moveReviewJobUp, saveReviewJob }))
vi.mock('../github/settings.js', () => ({ getWebhookSecret }))
vi.mock('../langfuse/settings.js', async importOriginal => ({ ...(await importOriginal()), getLangfuseConfig }))
vi.mock('../config.js', () => ({ default: { review: { concurrency: 1 } } }))

const { default: adminReviewsRouter } = await import('./admin-reviews.js')
const { _resetLangfuseProjectForTests } = await import('../langfuse/project.js')

const ADMIN = { id: 1, email: 'ada@example.com', name: 'Ada Lovelace', role: 'admin' }

let session = { user: ADMIN }

const app = express()
app.use(express.json())
app.use((req, _res, next) => {
  req.user = session.user
  if (session.impersonator) req.impersonator = session.impersonator
  next()
})
app.use('/api/admin/reviews', adminReviewsRouter)

const NOW = new Date('2026-12-31T10:10:00Z')
const LIST = { pullRequests: [], counts: { open: 0, closed: 0, all: 0 }, total: 0, repos: [] }

beforeEach(() => {
  vi.clearAllMocks()
  session = { user: ADMIN }
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  getWebhookSecret.mockResolvedValue('secret')
  listReviewActivity.mockResolvedValue({ running: [], waiting: [], lastFinishedAt: null })
  listReviewedPullRequests.mockResolvedValue(LIST)
  getLangfuseConfig.mockResolvedValue({ publicKey: null, secretKey: null, host: null, metadataOnly: false })
  _resetLangfuseProjectForTests()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('GET /api/admin/reviews/activity', () => {
  it('returns what runs and waits, how many fit at once and the server time', async () => {
    const running = [{ jobId: 7, kind: 'mention', title: 'Retry webhooks', requestedBy: 'jun' }]
    listReviewActivity.mockResolvedValue({ running, waiting: [], lastFinishedAt: null })

    const res = await request(app).get('/api/admin/reviews/activity')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      now: NOW.toISOString(),
      concurrency: 1,
      webhookConfigured: true,
      running,
      waiting: [],
      lastFinishedAt: null,
    })
  })

  it('says the webhook is not set up when there is no secret, without returning the secret', async () => {
    getWebhookSecret.mockResolvedValue('')

    const unset = await request(app).get('/api/admin/reviews/activity')

    getWebhookSecret.mockResolvedValue('super-secret-value')
    const set = await request(app).get('/api/admin/reviews/activity')

    expect(unset.body.webhookConfigured).toBe(false)
    expect(set.body.webhookConfigured).toBe(true)
    expect(JSON.stringify(set.body)).not.toContain('super-secret-value')
  })

  it('answers 500 with a generic message when the queue cannot be read', async () => {
    listReviewActivity.mockRejectedValue(new Error('connection refused'))

    const res = await request(app).get('/api/admin/reviews/activity')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to load the reviews in progress.' })
  })
})

describe('GET /api/admin/reviews', () => {
  it('lists the open pull requests of the first page by default', async () => {
    const res = await request(app).get('/api/admin/reviews')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ now: NOW.toISOString(), page: 1, pageSize: 20, ...LIST })
    expect(listReviewedPullRequests).toHaveBeenCalledTimes(1)
    expect(listReviewedPullRequests).toHaveBeenCalledWith({
      tab: 'open',
      page: 1,
      query: '',
      repo: '',
      severity: '',
      pageSize: 20,
      now: NOW,
    })
  })

  it('passes the tab, the page, the trimmed search, the repository and the severity', async () => {
    const res = await request(app)
      .get('/api/admin/reviews')
      .query({ tab: 'closed', page: '3', q: '  #1284 ', repo: 'acme/shop', severity: 'major' })

    expect(res.status).toBe(200)
    expect(res.body.page).toBe(3)
    expect(listReviewedPullRequests).toHaveBeenCalledTimes(1)
    expect(listReviewedPullRequests).toHaveBeenCalledWith({
      tab: 'closed',
      page: 3,
      query: '#1284',
      repo: 'acme/shop',
      severity: 'major',
      pageSize: 20,
      now: NOW,
    })
  })

  it('lists the pull requests that need attention', async () => {
    const res = await request(app).get('/api/admin/reviews').query({ tab: 'attention' })

    expect(res.status).toBe(200)
    expect(listReviewedPullRequests).toHaveBeenCalledTimes(1)
    expect(listReviewedPullRequests).toHaveBeenCalledWith(expect.objectContaining({ tab: 'attention', now: NOW }))
  })

  it.each([
    [{ tab: 'merged' }, 'tab must be one of open, attention, closed, all.'],
    [{ page: '0' }, 'page must be a positive whole number.'],
    [{ page: 'two' }, 'page must be a positive whole number.'],
    [{ q: 'x'.repeat(201) }, 'q must be a string of at most 200 characters.'],
    [{ repo: ['acme/shop', 'acme/api'] }, 'repo must be a string of at most 200 characters.'],
    [{ severity: 'blocker' }, 'severity must be one of critical, major, minor, nit.'],
  ])('rejects %j with 400', async (query, error) => {
    const res = await request(app).get('/api/admin/reviews').query(query)

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error })
    expect(listReviewedPullRequests).not.toHaveBeenCalled()
  })

  it('answers 500 with a generic message when the list cannot be read', async () => {
    listReviewedPullRequests.mockRejectedValue(new Error('relation does not exist'))

    const res = await request(app).get('/api/admin/reviews')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to load the pull requests.' })
  })
})

describe('GET /api/admin/reviews/attention', () => {
  it('counts the pull requests that need attention right now, without listing them', async () => {
    countNeedsAttention.mockResolvedValue(2)

    const res = await request(app).get('/api/admin/reviews/attention')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ count: 2 })
    expect(countNeedsAttention).toHaveBeenCalledTimes(1)
    expect(countNeedsAttention).toHaveBeenCalledWith(NOW)
    expect(findNeedsAttention).not.toHaveBeenCalled()
  })

  it('answers 500 with a generic message when they cannot be counted', async () => {
    countNeedsAttention.mockRejectedValue(new Error('relation does not exist'))

    const res = await request(app).get('/api/admin/reviews/attention')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to count the pull requests that need attention.' })
  })
})

describe('GET /api/admin/reviews/:id', () => {
  const STARTED_AT = '2026-12-31T10:03:00.000Z'
  const LANGFUSE = { publicKey: 'pk-lf-acme', secretKey: 'sk-lf-acme', host: 'https://cloud.langfuse.com' }

  function review(overrides = {}) {
    return { id: 40, status: 'running', startedAt: STARTED_AT, repoFullName: 'acme/shop', prNumber: 1284, ...overrides }
  }

  it('returns the review with the server time', async () => {
    findReview.mockResolvedValue(review({ passes: [], steps: [] }))

    const res = await request(app).get('/api/admin/reviews/40')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ now: NOW.toISOString(), review: review({ passes: [], steps: [], langfuseUrl: null }) })
    expect(findReview).toHaveBeenCalledTimes(1)
    expect(findReview).toHaveBeenCalledWith(40)
  })

  it('links to the Langfuse session of the pull request, and never sends the Langfuse keys', async () => {
    getLangfuseConfig.mockResolvedValue({ ...LANGFUSE, metadataOnly: false })
    global.fetch = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [{ id: 'proj-1' }] }) })
    findReview.mockResolvedValue(review({ status: 'done' }))

    const res = await request(app).get('/api/admin/reviews/40')

    expect(res.status).toBe(200)
    expect(res.body.review.langfuseUrl).toBe('https://cloud.langfuse.com/project/proj-1/sessions/acme%2Fshop%231284')
    expect(JSON.stringify(res.body)).not.toContain(LANGFUSE.publicKey)
    expect(JSON.stringify(res.body)).not.toContain(LANGFUSE.secretKey)
  })

  it.each([
    ['is not configured', () => {}],
    [
      'does not answer',
      () => {
        getLangfuseConfig.mockResolvedValue({ ...LANGFUSE, metadataOnly: false })
        global.fetch = vi.fn().mockRejectedValue(new TypeError('fetch failed'))
      },
    ],
  ])('returns the same review without a Langfuse link when Langfuse %s', async (_label, setUp) => {
    setUp()
    findReview.mockResolvedValue(review({ status: 'done' }))

    const res = await request(app).get('/api/admin/reviews/40')

    expect(res.status).toBe(200)
    expect(res.body.review).toEqual(review({ status: 'done', langfuseUrl: null }))
  })

  it.each([
    ['is still waiting its turn', { status: 'queued', startedAt: null }],
    ['was cancelled before it started', { status: 'cancelled', startedAt: null }],
  ])('has no Langfuse link for a review that %s', async (_label, fields) => {
    getLangfuseConfig.mockResolvedValue({ ...LANGFUSE, metadataOnly: false })
    global.fetch = vi.fn()
    findReview.mockResolvedValue(review(fields))

    const res = await request(app).get('/api/admin/reviews/40')

    expect(res.body.review.langfuseUrl).toBeNull()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('links a review recovered from GitHub, which has no start time, to its Langfuse session', async () => {
    getLangfuseConfig.mockResolvedValue({ ...LANGFUSE, metadataOnly: false })
    global.fetch = vi
      .fn()
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: [{ id: 'proj-1' }] }) })
    findReview.mockResolvedValue(review({ status: 'done', startedAt: null }))

    const res = await request(app).get('/api/admin/reviews/40')

    expect(res.body.review.langfuseUrl).toBe('https://cloud.langfuse.com/project/proj-1/sessions/acme%2Fshop%231284')
  })

  it('answers 404 for a review that does not exist and 400 for an id that is not a number', async () => {
    findReview.mockResolvedValue(null)

    const missing = await request(app).get('/api/admin/reviews/99')
    const invalid = await request(app).get('/api/admin/reviews/abc')

    expect(missing.status).toBe(404)
    expect(missing.body).toEqual({ error: 'Review not found.' })
    expect(invalid.status).toBe(400)
    expect(invalid.body).toEqual({ error: 'Invalid review ID.' })
    expect(findReview).toHaveBeenCalledTimes(1)
    expect(findReview).toHaveBeenCalledWith(99)
  })

  it('answers 500 with a generic message when the review cannot be read', async () => {
    findReview.mockRejectedValue(new Error('timeout'))

    const res = await request(app).get('/api/admin/reviews/40')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to load the review.' })
  })
})

describe('GET /api/admin/reviews/:owner/:repo/:number', () => {
  const PULL_REQUEST = {
    pullRequest: { repoFullName: 'acme/shop', prNumber: 1284, title: 'Keep the cart scroll' },
    findings: [],
    textOnlyFindings: [],
    reviews: [],
  }

  it('returns the pull request with its findings and reviews, and the server time', async () => {
    findReviewedPullRequest.mockResolvedValue(PULL_REQUEST)

    const res = await request(app).get('/api/admin/reviews/acme/shop/1284')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ now: NOW.toISOString(), ...PULL_REQUEST })
    expect(findReviewedPullRequest).toHaveBeenCalledTimes(1)
    expect(findReviewedPullRequest).toHaveBeenCalledWith({ repoFullName: 'acme/shop', prNumber: 1284 })
  })

  it('looks the repository up as it was written, leaving the letter case to the query', async () => {
    findReviewedPullRequest.mockResolvedValue(PULL_REQUEST)

    const res = await request(app).get('/api/admin/reviews/Acme/Shop.js/1284')

    expect(res.status).toBe(200)
    expect(findReviewedPullRequest).toHaveBeenCalledWith({ repoFullName: 'Acme/Shop.js', prNumber: 1284 })
  })

  it('answers 404 for a pull request Soporti never reviewed', async () => {
    findReviewedPullRequest.mockResolvedValue(null)

    const res = await request(app).get('/api/admin/reviews/acme/shop/99')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Pull request not found.' })
  })

  it.each([
    ['/api/admin/reviews/acme/shop/12a', 'Invalid pull request number.'],
    ['/api/admin/reviews/acme/shop/1234567890', 'Invalid pull request number.'],
    ['/api/admin/reviews/acme_corp/shop/12', 'Invalid repository.'],
    ['/api/admin/reviews/acme/sh%20op/12', 'Invalid repository.'],
  ])('answers 400 for %s without reading the database', async (path, error) => {
    const res = await request(app).get(path)

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error })
    expect(findReviewedPullRequest).not.toHaveBeenCalled()
  })

  it('answers 500 with a generic message when the pull request cannot be read', async () => {
    findReviewedPullRequest.mockRejectedValue(new Error('deadlock detected'))

    const res = await request(app).get('/api/admin/reviews/acme/shop/1284')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to load the pull request.' })
  })
})

describe('POST /api/admin/reviews/:id/cancel', () => {
  it('cancels the review in the name of the admin', async () => {
    cancelReviewJob.mockResolvedValue({ cancelled: true })

    const res = await request(app).post('/api/admin/reviews/40/cancel')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ cancelled: true })
    expect(cancelReviewJob).toHaveBeenCalledTimes(1)
    expect(cancelReviewJob).toHaveBeenCalledWith(40, 'Ada Lovelace')
  })

  it('names the admin by the email when the account has no name', async () => {
    session = { user: { ...ADMIN, name: null } }
    cancelReviewJob.mockResolvedValue({ cancelled: true })

    await request(app).post('/api/admin/reviews/40/cancel')

    expect(cancelReviewJob).toHaveBeenCalledWith(40, 'ada@example.com')
  })

  it.each([
    ['not_found', 404, 'Review not found.'],
    ['finished', 409, 'This review has already finished.'],
    ['posting', 409, 'This review is already being posted on GitHub, so it can no longer be cancelled.'],
  ])('answers a refusal for %s with %i and a clear sentence', async (refused, status, error) => {
    cancelReviewJob.mockResolvedValue({ cancelled: false, refused })

    const res = await request(app).post('/api/admin/reviews/40/cancel')

    expect(res.status).toBe(status)
    expect(res.body).toEqual({ error })
  })

  it('refuses while the admin is viewing Soporti as another user, touching nothing', async () => {
    session = { user: { id: 2, email: 'lee@example.com', role: 'user' }, impersonator: ADMIN }

    const res = await request(app).post('/api/admin/reviews/40/cancel')

    expect(res.status).toBe(403)
    expect(res.body.error).toMatch(/another user/)
    expect(cancelReviewJob).not.toHaveBeenCalled()
  })

  it('answers 400 for an id that is not a number', async () => {
    const res = await request(app).post('/api/admin/reviews/abc/cancel')

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'Invalid review ID.' })
    expect(cancelReviewJob).not.toHaveBeenCalled()
  })

  it('answers 500 with a generic message when the queue cannot be changed', async () => {
    cancelReviewJob.mockRejectedValue(new Error('deadlock detected'))

    const res = await request(app).post('/api/admin/reviews/40/cancel')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to cancel the review.' })
  })
})

describe('POST /api/admin/reviews/:id/move-up', () => {
  it('moves the review to the front of the queue in the name of the admin', async () => {
    moveReviewJobUp.mockResolvedValue({ moved: true })

    const res = await request(app).post('/api/admin/reviews/41/move-up')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ moved: true })
    expect(moveReviewJobUp).toHaveBeenCalledTimes(1)
    expect(moveReviewJobUp).toHaveBeenCalledWith(41, 'Ada Lovelace')
  })

  it.each([
    ['not_found', 404, 'Review not found.'],
    ['started', 409, 'This review has already started.'],
    ['finished', 409, 'This review has already finished.'],
  ])('answers a refusal for %s with %i and a clear sentence', async (refused, status, error) => {
    moveReviewJobUp.mockResolvedValue({ moved: false, refused })

    const res = await request(app).post('/api/admin/reviews/41/move-up')

    expect(res.status).toBe(status)
    expect(res.body).toEqual({ error })
  })

  it('refuses while the admin is viewing Soporti as another user, touching nothing', async () => {
    session = { user: { id: 2, email: 'lee@example.com', role: 'user' }, impersonator: ADMIN }

    const res = await request(app).post('/api/admin/reviews/41/move-up')

    expect(res.status).toBe(403)
    expect(moveReviewJobUp).not.toHaveBeenCalled()
  })

  it('answers 400 for an id that is not a number and 500 when the queue cannot be changed', async () => {
    moveReviewJobUp.mockRejectedValue(new Error('timeout'))

    const invalid = await request(app).post('/api/admin/reviews/x/move-up')
    const failed = await request(app).post('/api/admin/reviews/41/move-up')

    expect(invalid.status).toBe(400)
    expect(invalid.body).toEqual({ error: 'Invalid review ID.' })
    expect(failed.status).toBe(500)
    expect(failed.body).toEqual({ error: 'Failed to move the review up.' })
    expect(moveReviewJobUp).toHaveBeenCalledTimes(1)
  })
})

describe('POST /api/admin/reviews/:owner/:repo/:number/dismiss', () => {
  const SHOWN_AT = '2026-12-31T09:00:00.000Z'

  it('dismisses the notice that was shown, in the name of the admin', async () => {
    dismissAttention.mockResolvedValue(true)

    const res = await request(app).post('/api/admin/reviews/acme/shop/12/dismiss').send({ noticeAt: SHOWN_AT })

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ dismissed: true })
    expect(dismissAttention).toHaveBeenCalledTimes(1)
    expect(dismissAttention).toHaveBeenCalledWith(
      { repoFullName: 'acme/shop', prNumber: 12 },
      { until: new Date(SHOWN_AT), by: 'Ada Lovelace' }
    )
  })

  it('never dismisses past the time of the server, so nothing that comes later is hidden', async () => {
    dismissAttention.mockResolvedValue(true)

    await request(app).post('/api/admin/reviews/acme/shop/12/dismiss').send({ noticeAt: '2027-06-01T00:00:00.000Z' })

    expect(dismissAttention).toHaveBeenCalledTimes(1)
    expect(dismissAttention).toHaveBeenCalledWith(expect.anything(), { until: NOW, by: 'Ada Lovelace' })
  })

  it.each([
    [{}, 'noticeAt must be a date.'],
    [{ noticeAt: 'yesterday' }, 'noticeAt must be a date.'],
    [{ noticeAt: 1767171600000 }, 'noticeAt must be a date.'],
  ])('rejects %j with 400', async (body, error) => {
    const res = await request(app).post('/api/admin/reviews/acme/shop/12/dismiss').send(body)

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error })
    expect(dismissAttention).not.toHaveBeenCalled()
  })

  it('rejects an invalid address with 400', async () => {
    const res = await request(app).post('/api/admin/reviews/acme/shop/twelve/dismiss').send({ noticeAt: SHOWN_AT })

    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'Invalid pull request number.' })
    expect(dismissAttention).not.toHaveBeenCalled()
  })

  it('answers 404 when there is no such pull request', async () => {
    dismissAttention.mockResolvedValue(false)

    const res = await request(app).post('/api/admin/reviews/acme/shop/12/dismiss').send({ noticeAt: SHOWN_AT })

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Pull request not found.' })
  })

  it('refuses while an admin impersonates someone', async () => {
    session = { user: { id: 2, email: 'lee@example.com', role: 'user' }, impersonator: ADMIN }

    const res = await request(app).post('/api/admin/reviews/acme/shop/12/dismiss').send({ noticeAt: SHOWN_AT })

    expect(res.status).toBe(403)
    expect(dismissAttention).not.toHaveBeenCalled()
  })

  it('answers 500 with a generic message when the notice cannot be dismissed', async () => {
    dismissAttention.mockRejectedValue(new Error('deadlock detected'))

    const res = await request(app).post('/api/admin/reviews/acme/shop/12/dismiss').send({ noticeAt: SHOWN_AT })

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to dismiss the notice.' })
  })
})

describe('POST /api/admin/reviews/:owner/:repo/:number/reviews', () => {
  const OPEN = { id: 5, repoFullName: 'acme/shop', prNumber: 12, title: 'Keep the cart scroll', state: 'open' }

  it('queues a review of the latest commit, asked from Soporti in the name of the admin', async () => {
    findPullRequest.mockResolvedValue(OPEN)
    saveReviewJob.mockResolvedValue({ accepted: true, superseded: false, replacedIds: [] })

    const res = await request(app).post('/api/admin/reviews/acme/shop/12/reviews')

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: true })
    expect(findPullRequest).toHaveBeenCalledTimes(1)
    expect(findPullRequest).toHaveBeenCalledWith({ repoFullName: 'acme/shop', prNumber: 12 })
    expect(saveReviewJob).toHaveBeenCalledTimes(1)
    expect(saveReviewJob).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'soporti',
        repoFullName: 'acme/shop',
        prNumber: 12,
        headSha: 'HEAD',
        requestedBy: 'Ada Lovelace',
        dedupeKey: 'acme/shop#12@HEAD',
        supersedeKey: 'acme/shop#12',
      }),
      { isExclusive: true }
    )
  })

  it('names the admin by email when they have no name', async () => {
    session = { user: { ...ADMIN, name: null } }
    findPullRequest.mockResolvedValue(OPEN)
    saveReviewJob.mockResolvedValue({ accepted: true })

    await request(app).post('/api/admin/reviews/acme/shop/12/reviews')

    expect(saveReviewJob.mock.calls[0][0].requestedBy).toBe('ada@example.com')
  })

  it('asks for the review when the state of the pull request is not known yet, since the review checks GitHub first', async () => {
    findPullRequest.mockResolvedValue({ ...OPEN, state: null })
    saveReviewJob.mockResolvedValue({ accepted: true })

    const res = await request(app).post('/api/admin/reviews/acme/shop/12/reviews')

    expect(res.status).toBe(202)
    expect(saveReviewJob).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['closed', 'This pull request is already closed.'],
    ['merged', 'This pull request is already merged.'],
  ])('refuses a pull request that is %s with 409', async (state, error) => {
    findPullRequest.mockResolvedValue({ ...OPEN, state })

    const res = await request(app).post('/api/admin/reviews/acme/shop/12/reviews')

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error })
    expect(saveReviewJob).not.toHaveBeenCalled()
  })

  it('refuses with 409 when a review of that pull request is already waiting or running', async () => {
    findPullRequest.mockResolvedValue(OPEN)
    saveReviewJob.mockResolvedValue({ accepted: false, reason: 'busy' })

    const res = await request(app).post('/api/admin/reviews/acme/shop/12/reviews')

    expect(res.status).toBe(409)
    expect(res.body).toEqual({ error: 'This pull request already has a review waiting or running.' })
  })

  it('queues only the first of two requests in a row', async () => {
    findPullRequest.mockResolvedValue(OPEN)
    saveReviewJob.mockResolvedValueOnce({ accepted: true }).mockResolvedValueOnce({ accepted: false, reason: 'busy' })

    const first = await request(app).post('/api/admin/reviews/acme/shop/12/reviews')
    const second = await request(app).post('/api/admin/reviews/acme/shop/12/reviews')

    expect([first.status, second.status]).toEqual([202, 409])
  })

  it('answers 404 for a pull request Soporti never reviewed', async () => {
    findPullRequest.mockResolvedValue(null)

    const res = await request(app).post('/api/admin/reviews/acme/shop/99/reviews')

    expect(res.status).toBe(404)
    expect(res.body).toEqual({ error: 'Pull request not found.' })
    expect(saveReviewJob).not.toHaveBeenCalled()
  })

  it('refuses while viewing Soporti as another user', async () => {
    session = { user: ADMIN, impersonator: { id: 2 } }

    const res = await request(app).post('/api/admin/reviews/acme/shop/12/reviews')

    expect(res.status).toBe(403)
    expect(findPullRequest).not.toHaveBeenCalled()
    expect(saveReviewJob).not.toHaveBeenCalled()
  })

  it('rejects an invalid address with 400', async () => {
    const res = await request(app).post('/api/admin/reviews/acme/shop/abc/reviews')

    expect(res.status).toBe(400)
    expect(findPullRequest).not.toHaveBeenCalled()
  })

  it('returns a generic 500 when the queue cannot be written', async () => {
    findPullRequest.mockResolvedValue(OPEN)
    saveReviewJob.mockRejectedValue(new Error('connection refused at 10.0.0.5'))

    const res = await request(app).post('/api/admin/reviews/acme/shop/12/reviews')

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to ask for a review.' })
    expect(console.error).toHaveBeenCalledWith('Failed to ask for a review:', expect.any(Error))
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import express from 'express'
import request from 'supertest'

const listReviewActivity = vi.fn()
const listReviewedPullRequests = vi.fn()
const findReview = vi.fn()
const findReviewedPullRequest = vi.fn()
const getWebhookSecret = vi.fn()

vi.mock('../db/pr-review-list.js', () => ({ listReviewActivity, listReviewedPullRequests, findReview }))
vi.mock('../db/pr-review-pull-request.js', () => ({ findReviewedPullRequest }))
vi.mock('../github/settings.js', () => ({ getWebhookSecret }))
vi.mock('../config.js', () => ({ default: { review: { concurrency: 1 } } }))

const { default: adminReviewsRouter } = await import('./admin-reviews.js')

const app = express()
app.use((req, _res, next) => {
  req.user = { id: 1, email: 'ada@example.com', role: 'admin' }
  next()
})
app.use('/api/admin/reviews', adminReviewsRouter)

const NOW = new Date('2026-12-31T10:10:00Z')
const LIST = { pullRequests: [], counts: { open: 0, closed: 0, all: 0 }, total: 0, repos: [] }

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  getWebhookSecret.mockResolvedValue('secret')
  listReviewActivity.mockResolvedValue({ running: [], waiting: [], lastFinishedAt: null })
  listReviewedPullRequests.mockResolvedValue(LIST)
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
    })
  })

  it.each([
    [{ tab: 'attention' }, 'tab must be one of open, closed, all.'],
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

describe('GET /api/admin/reviews/:id', () => {
  it('returns the review with the server time', async () => {
    const review = { id: 40, status: 'running', passes: [], steps: [] }
    findReview.mockResolvedValue(review)

    const res = await request(app).get('/api/admin/reviews/40')

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ now: NOW.toISOString(), review })
    expect(findReview).toHaveBeenCalledTimes(1)
    expect(findReview).toHaveBeenCalledWith(40)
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

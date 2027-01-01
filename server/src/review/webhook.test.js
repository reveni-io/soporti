import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createHmac } from 'node:crypto'
import express from 'express'
import request from 'supertest'

const mockCreateIssueCommentReaction = vi.fn()
const mockCreateReviewCommentReaction = vi.fn()
const mockRecordPullRequestChange = vi.fn()
const mockSaveFindingReply = vi.fn()

vi.mock('../github/client.js', () => ({
  createIssueCommentReaction: mockCreateIssueCommentReaction,
  createReviewCommentReaction: mockCreateReviewCommentReaction,
}))

vi.mock('./pr-changes.js', () => ({ recordPullRequestChange: mockRecordPullRequestChange }))
vi.mock('../db/pr-review-finding-replies.js', () => ({ saveFindingReply: mockSaveFindingReply }))

const { createGithubWebhookRouter } = await import('./webhook.js')

const SECRET = 'webhook-secret'
const DEBOUNCE_MS = 120_000

function sign(body) {
  return `sha256=${createHmac('sha256', SECRET).update(body).digest('hex')}`
}

function triggerPayload() {
  return {
    action: 'review_requested',
    requested_reviewer: { login: 'soporti-bot' },
    repository: { full_name: 'acme-io/app' },
    pull_request: {
      number: 7,
      state: 'open',
      title: 'Fix rounding',
      body: '',
      user: { login: 'dev' },
      head: { sha: 'deadbeef' },
      base: { ref: 'main' },
      additions: 3,
      deletions: 1,
    },
  }
}

function commandPayload({ association = 'MEMBER', body = '@soporti-bot review' } = {}) {
  return {
    action: 'created',
    repository: { full_name: 'acme-io/app' },
    issue: { number: 7, pull_request: { url: 'x' } },
    comment: { id: 300, body, user: { login: 'dev' }, author_association: association },
  }
}

function pushPayload(sha, { labels = [{ name: 'soporti-review' }] } = {}) {
  const payload = triggerPayload()
  return {
    ...payload,
    action: 'synchronize',
    requested_reviewer: undefined,
    pull_request: { ...payload.pull_request, head: { sha }, labels },
  }
}

function buildApp(queue, { getSecret = async () => SECRET, logger = console, reviewOnPush = true } = {}) {
  const app = express()
  app.use(
    '/api/webhooks/github',
    createGithubWebhookRouter({
      getSecret,
      label: 'soporti-review',
      reviewOnPush,
      pushDebounceMs: DEBOUNCE_MS,
      getReviewerLogin: () => 'soporti-bot',
      queue,
      logger,
    })
  )
  return app
}

function post(app, payload, { signature, event = 'pull_request' } = {}) {
  const body = JSON.stringify(payload)
  return request(app)
    .post('/api/webhooks/github')
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', event)
    .set('X-Hub-Signature-256', signature ?? sign(body))
    .send(body)
}

describe('POST /api/webhooks/github', () => {
  let queue

  beforeEach(() => {
    vi.clearAllMocks()
    queue = { enqueue: vi.fn(() => ({ accepted: true })) }
    mockCreateIssueCommentReaction.mockResolvedValue({ id: 1, content: 'eyes' })
    mockCreateReviewCommentReaction.mockResolvedValue({ id: 2, content: 'eyes' })
  })

  it('queues a review for a valid signed trigger and responds 202', async () => {
    const res = await post(buildApp(queue), triggerPayload())

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: true })
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'review_requested',
        dedupeKey: 'acme-io/app#7@deadbeef',
        supersedeKey: 'acme-io/app#7',
      })
    )
  })

  it('saves the change of a merged PR without queueing anything', async () => {
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const payload = {
      ...triggerPayload(),
      action: 'closed',
      pull_request: { ...triggerPayload().pull_request, state: 'closed', merged_at: '2026-12-31T09:30:00Z' },
    }

    const res = await post(buildApp(queue, { logger }), payload)

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: false })
    expect(queue.enqueue).not.toHaveBeenCalled()
    expect(mockRecordPullRequestChange).toHaveBeenCalledTimes(1)
    expect(mockRecordPullRequestChange).toHaveBeenCalledWith(
      { action: 'closed', repoFullName: 'acme-io/app', pr: payload.pull_request },
      { logger, reviewerLogin: 'soporti-bot' }
    )
  })

  it('queues a review request without saving anything about the PR', async () => {
    const res = await post(buildApp(queue), triggerPayload())

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: true })
    expect(mockRecordPullRequestChange).not.toHaveBeenCalled()
  })

  it('queues a reply for a signed comment that mentions the reviewer', async () => {
    const payload = {
      action: 'created',
      repository: { full_name: 'acme-io/app' },
      issue: { number: 7, pull_request: { url: 'x' } },
      comment: {
        id: 100,
        body: 'hey @soporti-bot, story sc-1234 says otherwise',
        user: { login: 'dev' },
        author_association: 'MEMBER',
      },
    }

    const res = await post(buildApp(queue), payload, { event: 'issue_comment' })

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: true })
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'mention', channel: 'issue', dedupeKey: 'acme-io/app#7@mention-100' })
    )
    expect(queue.enqueue.mock.calls[0][0].supersedeKey).toBeUndefined()
  })

  it('saves a reply in the thread of a finding and still answers it when it mentions the reviewer', async () => {
    const payload = {
      action: 'created',
      repository: { full_name: 'acme-io/app' },
      pull_request: { number: 7, title: 'Fix rounding' },
      comment: {
        id: 4224005530,
        in_reply_to_id: 4224005529,
        body: '@soporti-bot is this still needed after the refactor?',
        user: { login: 'dev' },
        author_association: 'MEMBER',
        html_url: 'https://github.com/acme-io/app/pull/7#discussion_r4224005530',
        created_at: '2027-01-01T09:30:00Z',
        updated_at: '2027-01-01T09:30:00Z',
      },
    }

    const res = await post(buildApp(queue), payload, { event: 'pull_request_review_comment' })

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: true })
    expect(mockSaveFindingReply).toHaveBeenCalledTimes(1)
    expect(mockSaveFindingReply).toHaveBeenCalledWith(
      '4224005529',
      expect.objectContaining({
        githubCommentId: '4224005530',
        author: 'dev',
        body: '@soporti-bot is this still needed after the refactor?',
        deletedAt: null,
      })
    )
    expect(queue.enqueue).toHaveBeenCalledTimes(1)
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'mention', channel: 'review_thread', inReplyToId: 4224005529 })
    )
  })

  it('saves an edited reply without queueing anything', async () => {
    const payload = {
      action: 'edited',
      repository: { full_name: 'acme-io/app' },
      pull_request: { number: 7 },
      comment: {
        id: 4224005530,
        in_reply_to_id: 4224005529,
        body: 'Fixed in 1a2b3c4.',
        user: { login: 'dev' },
        created_at: '2027-01-01T09:30:00Z',
        updated_at: '2027-01-01T09:45:00Z',
      },
    }

    const res = await post(buildApp(queue), payload, { event: 'pull_request_review_comment' })

    expect(res.body).toEqual({ queued: false })
    expect(mockSaveFindingReply).toHaveBeenCalledTimes(1)
    expect(mockSaveFindingReply.mock.calls[0][1]).toEqual(
      expect.objectContaining({ body: 'Fixed in 1a2b3c4.', githubUpdatedAt: new Date('2027-01-01T09:45:00Z') })
    )
    expect(queue.enqueue).not.toHaveBeenCalled()
  })

  it('queues a review of the current head for a review command from a member and reacts to the comment', async () => {
    const res = await post(buildApp(queue), commandPayload(), { event: 'issue_comment' })

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: true })
    expect(queue.enqueue).toHaveBeenCalledTimes(1)
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'mention_command',
        headSha: 'HEAD',
        dedupeKey: 'acme-io/app#7@HEAD',
        supersedeKey: 'acme-io/app#7',
      })
    )
    expect(mockCreateIssueCommentReaction).toHaveBeenCalledTimes(1)
    expect(mockCreateIssueCommentReaction).toHaveBeenCalledWith('acme-io/app', 300, 'eyes')
    expect(mockCreateReviewCommentReaction).not.toHaveBeenCalled()
  })

  it('reacts on the review comment when the command is posted in a review thread', async () => {
    const payload = {
      action: 'created',
      repository: { full_name: 'acme-io/app' },
      pull_request: { number: 7 },
      comment: { id: 400, body: '@soporti-bot review', user: { login: 'dev' }, author_association: 'OWNER' },
    }

    const res = await post(buildApp(queue), payload, { event: 'pull_request_review_comment' })

    expect(res.body).toEqual({ queued: true })
    expect(queue.enqueue).toHaveBeenCalledWith(expect.objectContaining({ kind: 'mention_command', commentId: 400 }))
    expect(mockCreateReviewCommentReaction).toHaveBeenCalledTimes(1)
    expect(mockCreateReviewCommentReaction).toHaveBeenCalledWith('acme-io/app', 400, 'eyes')
    expect(mockCreateIssueCommentReaction).not.toHaveBeenCalled()
  })

  it('logs that the command supersedes an older review of the same PR', async () => {
    queue.enqueue.mockResolvedValue({ accepted: true, superseded: true })
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

    const res = await post(buildApp(queue, { logger }), commandPayload(), { event: 'issue_comment' })

    expect(res.body).toEqual({ queued: true })
    expect(queue.enqueue).toHaveBeenCalledTimes(1)
    expect(queue.enqueue).toHaveBeenCalledWith(expect.objectContaining({ kind: 'mention_command' }))
    expect(logger.log).toHaveBeenCalledTimes(1)
    expect(logger.log).toHaveBeenCalledWith(
      '[review] Queued mention_command for acme-io/app#7@HEAD (superseding an older review of this PR)'
    )
  })

  it('does not react to the command when the review cannot be stored', async () => {
    queue.enqueue.mockRejectedValue(new Error('db down'))
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

    const res = await post(buildApp(queue, { logger }), commandPayload(), { event: 'issue_comment' })

    expect(res.status).toBe(500)
    expect(mockCreateIssueCommentReaction).not.toHaveBeenCalled()
  })

  it('ignores mentions from authors who are not owners, members or collaborators', async () => {
    const command = await post(buildApp(queue), commandPayload({ association: 'NONE' }), { event: 'issue_comment' })
    const question = await post(
      buildApp(queue),
      commandPayload({ association: 'CONTRIBUTOR', body: '@soporti-bot what is in the users table?' }),
      { event: 'issue_comment' }
    )

    expect(command.status).toBe(202)
    expect(command.body).toEqual({ queued: false })
    expect(question.status).toBe(202)
    expect(question.body).toEqual({ queued: false })
    expect(queue.enqueue).not.toHaveBeenCalled()
    expect(mockCreateIssueCommentReaction).not.toHaveBeenCalled()
  })

  it('does not react when the review command is deduped against a pending one', async () => {
    queue.enqueue.mockReturnValue({ accepted: false, reason: 'in-flight' })

    const res = await post(buildApp(queue), commandPayload(), { event: 'issue_comment' })

    expect(res.body).toEqual({ queued: false, reason: 'in-flight' })
    expect(mockCreateIssueCommentReaction).not.toHaveBeenCalled()
  })

  it('still queues the review when the reaction on the command fails', async () => {
    mockCreateIssueCommentReaction.mockRejectedValue(new Error('rate limited'))
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

    const res = await post(buildApp(queue, { logger }), commandPayload(), { event: 'issue_comment' })

    expect(res.body).toEqual({ queued: true })
    await vi.waitFor(() => {
      expect(logger.warn).toHaveBeenCalledWith(
        '[review] Could not react to the review command on acme-io/app#7@HEAD (rate limited)'
      )
    })
  })

  it('accepts but does not queue comments without a mention', async () => {
    const payload = {
      action: 'created',
      repository: { full_name: 'acme-io/app' },
      issue: { number: 7, pull_request: { url: 'x' } },
      comment: { id: 101, body: 'just chatting', user: { login: 'dev' }, author_association: 'MEMBER' },
    }

    const res = await post(buildApp(queue), payload, { event: 'issue_comment' })

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: false })
    expect(queue.enqueue).not.toHaveBeenCalled()
  })

  it('rejects an invalid signature with 401 and never touches the queue', async () => {
    const res = await post(buildApp(queue), triggerPayload(), { signature: 'sha256=' + '0'.repeat(64) })

    expect(res.status).toBe(401)
    expect(queue.enqueue).not.toHaveBeenCalled()
  })

  it('logs a warning on invalid signature so secret mismatches are visible server-side', async () => {
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const app = express()
    app.use(
      '/api/webhooks/github',
      createGithubWebhookRouter({
        getSecret: async () => SECRET,
        label: 'soporti-review',
        getReviewerLogin: () => 'soporti-bot',
        queue,
        logger,
      })
    )

    const body = JSON.stringify(triggerPayload())
    await request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'pull_request')
      .set('X-GitHub-Delivery', 'delivery-guid-123')
      .set('X-Hub-Signature-256', 'sha256=' + '0'.repeat(64))
      .send(body)

    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(logger.warn.mock.calls[0][0]).toContain('secret mismatch')
    expect(logger.warn.mock.calls[0][0]).toContain('delivery=delivery-guid-123')
  })

  it('rejects a missing signature header with 401', async () => {
    const body = JSON.stringify(triggerPayload())
    const res = await request(buildApp(queue))
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'pull_request')
      .send(body)

    expect(res.status).toBe(401)
    expect(queue.enqueue).not.toHaveBeenCalled()
  })

  it('answers 429 once a caller exceeds 600 deliveries a minute', async () => {
    const app = buildApp(queue, { logger: { log: vi.fn(), warn: vi.fn(), error: vi.fn() } })
    const statuses = []

    for (let i = 0; i < 601; i += 1) {
      const res = await request(app).post('/api/webhooks/github').set('Content-Type', 'application/json').send('{}')
      statuses.push(res.status)
    }

    expect(statuses.slice(0, 600).every(status => status === 401)).toBe(true)
    expect(statuses[600]).toBe(429)
    expect(queue.enqueue).not.toHaveBeenCalled()
  })

  it('rejects a body that is not JSON with 401 and keeps serving later deliveries', async () => {
    const app = buildApp(queue)

    const rejected = await request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', 'text/plain')
      .set('X-GitHub-Event', 'pull_request')
      .set('X-Hub-Signature-256', sign('x'))
      .send('x')
    const accepted = await post(app, triggerPayload())

    expect(rejected.status).toBe(401)
    expect(accepted.status).toBe(202)
    expect(queue.enqueue).toHaveBeenCalledTimes(1)
  })

  it('answers 500 and logs the error when handling a delivery fails', async () => {
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }
    queue.enqueue.mockImplementation(() => {
      throw new Error('queue exploded')
    })

    const res = await post(buildApp(queue, { logger }), triggerPayload())

    expect(res.status).toBe(500)
    expect(res.body).toEqual({ error: 'Failed to handle the webhook delivery.' })
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith('[review] Failed to handle the webhook delivery:', expect.any(Error))
  })

  it('accepts but does not queue non-trigger events', async () => {
    const payload = { ...triggerPayload(), action: 'opened' }
    const res = await post(buildApp(queue), payload)

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: false })
    expect(queue.enqueue).not.toHaveBeenCalled()
  })

  it('accepts but does not queue events of another type', async () => {
    const res = await post(buildApp(queue), triggerPayload(), { event: 'issues' })

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: false })
  })

  it('rejects unparseable JSON with 400 when correctly signed', async () => {
    const body = '{not json'
    const res = await request(buildApp(queue))
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'pull_request')
      .set('X-Hub-Signature-256', sign(body))
      .send(body)

    expect(res.status).toBe(400)
  })

  it('reports a deduped job as not queued', async () => {
    queue.enqueue.mockReturnValue({ accepted: false, reason: 'in-flight' })
    const res = await post(buildApp(queue), triggerPayload())

    expect(res.status).toBe(202)
    expect(res.body).toEqual({ queued: false, reason: 'in-flight' })
  })

  it('returns 503 when no webhook secret is stored (feature disabled)', async () => {
    const app = buildApp(queue, { getSecret: async () => null })
    const res = await post(app, triggerPayload())

    expect(res.status).toBe(503)
    expect(res.body.error).toContain('not configured')
    expect(queue.enqueue).not.toHaveBeenCalled()
  })

  it('returns 503 when the secret cannot be read (DB down)', async () => {
    const app = buildApp(queue, {
      getSecret: async () => {
        throw new Error('db down')
      },
    })
    const res = await post(app, triggerPayload())

    expect(res.status).toBe(503)
    expect(queue.enqueue).not.toHaveBeenCalled()
  })

  describe('review on push', () => {
    it('queues a delayed re-review for a push to a PR carrying the review label', async () => {
      const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

      const res = await post(buildApp(queue, { logger }), pushPayload('f00d'))

      expect(res.status).toBe(202)
      expect(res.body).toEqual({ queued: true })
      expect(queue.enqueue).toHaveBeenCalledTimes(1)
      expect(queue.enqueue).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'synchronize',
          headSha: 'f00d',
          dedupeKey: 'acme-io/app#7@f00d',
          supersedeKey: 'acme-io/app#7',
          delayMs: DEBOUNCE_MS,
        })
      )
      expect(logger.log).toHaveBeenCalledWith(
        '[review] Queued synchronize for acme-io/app#7@f00d to start in 120s unless a newer push replaces it'
      )
      expect(mockRecordPullRequestChange).toHaveBeenCalledTimes(1)
      expect(mockRecordPullRequestChange).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'synchronize', repoFullName: 'acme-io/app' }),
        { logger, reviewerLogin: 'soporti-bot' }
      )
    })

    it('queues nothing for a push to a PR without the review label', async () => {
      const res = await post(buildApp(queue), pushPayload('f00d', { labels: [{ name: 'bug' }] }))

      expect(res.status).toBe(202)
      expect(res.body).toEqual({ queued: false })
      expect(queue.enqueue).not.toHaveBeenCalled()
    })

    it('does nothing for a push when review on push is turned off', async () => {
      const res = await post(buildApp(queue, { reviewOnPush: false }), pushPayload('f00d'))

      expect(res.body).toEqual({ queued: false })
      expect(queue.enqueue).not.toHaveBeenCalled()
    })
  })
})

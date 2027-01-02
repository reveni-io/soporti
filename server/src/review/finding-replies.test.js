import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockSaveFindingReply = vi.fn()
const mockReadUnreadReplies = vi.fn()
vi.mock('../db/pr-review-finding-replies.js', () => ({ saveFindingReply: mockSaveFindingReply }))
vi.mock('./reply-reading.js', () => ({ readUnreadReplies: mockReadUnreadReplies }))

const { detectFindingReply, recordFindingReply } = await import('./finding-replies.js')

const NOW = new Date('2027-01-01T10:00:00Z')
const EVENT = 'pull_request_review_comment'

function replyPayload(action = 'created', overrides = {}) {
  return {
    action,
    repository: { full_name: 'acme/shop' },
    pull_request: { number: 7, title: 'Fix rounding' },
    comment: {
      id: 4224005530,
      in_reply_to_id: 4224005529,
      user: { login: 'dev' },
      author_association: 'MEMBER',
      body: 'Fixed in the next commit.',
      html_url: 'https://github.com/acme/shop/pull/7#discussion_r4224005530',
      created_at: '2027-01-01T09:30:00Z',
      updated_at: '2027-01-01T09:30:00Z',
      ...overrides,
    },
  }
}

function detect(payload, { eventName = EVENT, reviewerLogin = 'soporti-bot' } = {}) {
  return detectFindingReply({ eventName, payload, reviewerLogin })
}

describe('detectFindingReply', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => vi.useRealTimers())

  it('reads a new reply with who wrote it and their association to the repo, what it says, when and its link, and the comment it answers as text', () => {
    expect(detect(replyPayload())).toEqual({
      inReplyToId: '4224005529',
      reply: {
        githubCommentId: '4224005530',
        author: 'dev',
        authorAssociation: 'MEMBER',
        body: 'Fixed in the next commit.',
        url: 'https://github.com/acme/shop/pull/7#discussion_r4224005530',
        githubCreatedAt: new Date('2027-01-01T09:30:00Z'),
        githubUpdatedAt: new Date('2027-01-01T09:30:00Z'),
        deletedAt: null,
      },
    })
  })

  it('reads an edited reply with the time GitHub edited it', () => {
    const payload = replyPayload('edited', { body: 'Fixed in 1a2b3c4.', updated_at: '2027-01-01T09:45:00Z' })

    const { reply } = detect(payload)

    expect(reply.body).toBe('Fixed in 1a2b3c4.')
    expect(reply.githubUpdatedAt).toEqual(new Date('2027-01-01T09:45:00Z'))
    expect(reply.deletedAt).toBeNull()
  })

  it('marks a deleted reply as deleted now instead of dropping it', () => {
    const { reply } = detect(replyPayload('deleted'))

    expect(reply.githubCommentId).toBe('4224005530')
    expect(reply.deletedAt).toEqual(NOW)
  })

  it('redacts a secret in the reply before it is saved', () => {
    const { reply } = detect(replyPayload('created', { body: 'Rotated ghp_abcdefghijklmnopqrstuvwxyz0123456789' }))

    expect(reply.body).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz0123456789')
  })

  it('ignores what Soporti writes itself, its bot account included and whatever the case', () => {
    expect(detect(replyPayload('created', { user: { login: 'soporti-bot' } }))).toBeNull()
    expect(detect(replyPayload('edited', { user: { login: 'Soporti-Bot[bot]' } }))).toBeNull()
  })

  it('saves nothing while the reviewer login is unknown, so a comment of Soporti never counts as a reply', () => {
    expect(detect(replyPayload(), { reviewerLogin: null })).toBeNull()
  })

  it('ignores a comment that opens a thread, another action and another event', () => {
    expect(detect(replyPayload('created', { in_reply_to_id: undefined }))).toBeNull()
    expect(detect(replyPayload('resolved'))).toBeNull()
    expect(detect(replyPayload(), { eventName: 'issue_comment' })).toBeNull()
  })
})

describe('recordFindingReply', () => {
  const logger = { error: vi.fn() }
  const detected = {
    inReplyToId: '4224005529',
    reply: { githubCommentId: '4224005530', authorAssociation: 'MEMBER', body: 'Done.' },
  }

  beforeEach(() => vi.clearAllMocks())

  it('saves the reply under the comment it answers, then reads it in the background without making the delivery wait', async () => {
    mockSaveFindingReply.mockResolvedValue(true)
    mockReadUnreadReplies.mockReturnValue(new Promise(() => {}))

    await recordFindingReply(detected, { logger })

    expect(mockSaveFindingReply).toHaveBeenCalledTimes(1)
    expect(mockSaveFindingReply).toHaveBeenCalledWith('4224005529', detected.reply)
    expect(mockReadUnreadReplies).toHaveBeenCalledTimes(1)
    expect(mockReadUnreadReplies).toHaveBeenCalledWith({ logger })
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('reads nothing for a reply from an account that is not an owner, member or collaborator of the repo', async () => {
    mockSaveFindingReply.mockResolvedValue(true)

    for (const authorAssociation of ['NONE', 'CONTRIBUTOR', 'FIRST_TIME_CONTRIBUTOR', null]) {
      await recordFindingReply({ ...detected, reply: { ...detected.reply, authorAssociation } }, { logger })
    }

    expect(mockSaveFindingReply).toHaveBeenCalledTimes(4)
    expect(mockReadUnreadReplies).not.toHaveBeenCalled()
  })

  it('reads the reply of an owner or a collaborator', async () => {
    mockSaveFindingReply.mockResolvedValue(true)
    mockReadUnreadReplies.mockResolvedValue(undefined)

    await recordFindingReply({ ...detected, reply: { ...detected.reply, authorAssociation: 'OWNER' } }, { logger })
    await recordFindingReply(
      { ...detected, reply: { ...detected.reply, authorAssociation: 'COLLABORATOR' } },
      { logger }
    )

    expect(mockReadUnreadReplies).toHaveBeenCalledTimes(2)
    expect(mockReadUnreadReplies.mock.calls).toEqual([[{ logger }], [{ logger }]])
  })

  it('reads nothing for a deleted reply or a reply to a comment that is not a finding', async () => {
    mockSaveFindingReply.mockResolvedValueOnce(true).mockResolvedValueOnce(false)

    await recordFindingReply({ ...detected, reply: { ...detected.reply, deletedAt: NOW } }, { logger })
    await recordFindingReply(detected, { logger })

    expect(mockSaveFindingReply).toHaveBeenCalledTimes(2)
    expect(mockReadUnreadReplies).not.toHaveBeenCalled()
  })

  it('logs a failed save instead of throwing, so the delivery still goes on', async () => {
    const failure = new Error('connection refused')
    mockSaveFindingReply.mockRejectedValue(failure)

    await expect(recordFindingReply(detected, { logger })).resolves.toBeUndefined()

    expect(mockReadUnreadReplies).not.toHaveBeenCalled()

    expect(logger.error).toHaveBeenCalledWith(
      '[review] Failed to save the reply %s to the comment %s:',
      '4224005530',
      '4224005529',
      failure
    )
  })
})

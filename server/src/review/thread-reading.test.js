import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockListReviewThreads = vi.fn()
const mockUpdateStoredPullRequest = vi.fn()
const mockListThreadedFindings = vi.fn()
const mockSaveThreadReading = vi.fn()

vi.mock('../github/client.js', () => ({ listReviewThreads: mockListReviewThreads }))
vi.mock('../db/pr-reviews.js', () => ({ updateStoredPullRequest: mockUpdateStoredPullRequest }))
vi.mock('../db/pr-review-threads.js', () => ({
  listThreadedFindings: mockListThreadedFindings,
  saveThreadReading: mockSaveThreadReading,
}))

const { readFindingThreads, saveFindingThreads } = await import('./thread-reading.js')

const READ_AT = new Date('2027-01-01T10:00:00Z')
const OPTIONS = { reviewerLogin: 'soporti-bot' }
const PULL = { id: 5, repoFullName: 'acme/shop', prNumber: 7 }
const MERGED = { number: 7, state: 'closed', merged_at: '2027-01-01T09:55:00Z', closed_at: '2027-01-01T09:55:00Z' }

function comment(databaseId, author, body = `comment by ${author}`) {
  return {
    databaseId,
    author,
    authorAssociation: 'MEMBER',
    body,
    url: `https://github.com/acme/shop/pull/7#discussion_r${databaseId}`,
    createdAt: '2027-01-01T09:30:00Z',
    updatedAt: '2027-01-01T09:40:00Z',
  }
}

function thread(id, comments, overrides = {}) {
  return { id, isResolved: false, resolvedBy: null, hasAllComments: true, comments, ...overrides }
}

function savedThreads() {
  return mockSaveThreadReading.mock.calls[0][1].findingThreads
}

describe('saveFindingThreads', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockSaveThreadReading.mockResolvedValue(undefined)
  })

  it('saves each finding thread with who resolved it and the replies of other people, never what Soporti wrote', async () => {
    mockListThreadedFindings.mockResolvedValue([{ id: 31, githubCommentId: '4224005529', githubThreadId: 'PRRT_a' }])
    const threads = [
      thread(
        'PRRT_a',
        [
          comment('4224005529', 'soporti-bot'),
          comment('4224005530', 'dev', 'It is intended, see the story.'),
          comment('4224005531', 'Soporti-Bot[bot]'),
        ],
        { isResolved: true, resolvedBy: 'dev' }
      ),
    ]

    await saveFindingThreads(5, { readAt: READ_AT, threads }, OPTIONS)

    expect(mockListThreadedFindings).toHaveBeenCalledWith(5)
    expect(mockSaveThreadReading).toHaveBeenCalledTimes(1)
    expect(mockSaveThreadReading.mock.calls[0][0]).toBe(5)
    expect(mockSaveThreadReading.mock.calls[0][1].readAt).toBe(READ_AT)
    expect(savedThreads()).toEqual([
      {
        findingId: 31,
        threadId: 'PRRT_a',
        isResolved: true,
        resolvedBy: 'dev',
        hasAllComments: true,
        replies: [
          {
            githubCommentId: '4224005530',
            author: 'dev',
            authorAssociation: 'MEMBER',
            body: 'It is intended, see the story.',
            url: 'https://github.com/acme/shop/pull/7#discussion_r4224005530',
            githubCreatedAt: new Date('2027-01-01T09:30:00Z'),
            githubUpdatedAt: new Date('2027-01-01T09:40:00Z'),
            deletedAt: null,
          },
        ],
      },
    ])
  })

  it('keeps Soporti as who resolved a thread it closed because it saw the finding fixed', async () => {
    mockListThreadedFindings.mockResolvedValue([{ id: 31, githubCommentId: '4224005529', githubThreadId: 'PRRT_a' }])
    const threads = [
      thread('PRRT_a', [comment('4224005529', 'soporti-bot')], { isResolved: true, resolvedBy: 'soporti-bot' }),
    ]

    await saveFindingThreads(5, { readAt: READ_AT, threads }, OPTIONS)

    expect(savedThreads()).toEqual([expect.objectContaining({ resolvedBy: 'soporti-bot', replies: [] })])
  })

  it('finds the thread of a finding saved without one by its first comment, so the thread id can be completed', async () => {
    mockListThreadedFindings.mockResolvedValue([{ id: 31, githubCommentId: '4224005529', githubThreadId: null }])
    const threads = [
      thread('PRRT_other', [comment('4224001000', 'dev')]),
      thread('PRRT_a', [comment('4224005529', 'soporti-bot')]),
    ]

    await saveFindingThreads(5, { readAt: READ_AT, threads }, OPTIONS)

    expect(savedThreads().map(({ findingId, threadId }) => [findingId, threadId])).toEqual([[31, 'PRRT_a']])
  })

  it('still reads the replies of a thread whose Soporti comment was deleted, by the thread id it saved', async () => {
    mockListThreadedFindings.mockResolvedValue([{ id: 31, githubCommentId: '4224005529', githubThreadId: 'PRRT_a' }])
    const threads = [thread('PRRT_a', [comment('4224005530', 'dev', 'Done.')])]

    await saveFindingThreads(5, { readAt: READ_AT, threads }, OPTIONS)

    expect(savedThreads()[0].replies.map(reply => [reply.githubCommentId, reply.body])).toEqual([
      ['4224005530', 'Done.'],
    ])
  })

  it('flags a thread that came back without all its comments, so no reply is taken for deleted', async () => {
    mockListThreadedFindings.mockResolvedValue([{ id: 31, githubCommentId: '4224005529', githubThreadId: 'PRRT_a' }])
    const threads = [thread('PRRT_a', [comment('4224005529', 'soporti-bot')], { hasAllComments: false })]

    await saveFindingThreads(5, { readAt: READ_AT, threads }, OPTIONS)

    expect(savedThreads()[0].hasAllComments).toBe(false)
  })

  it('redacts a secret in a reply before it is saved', async () => {
    mockListThreadedFindings.mockResolvedValue([{ id: 31, githubCommentId: '4224005529', githubThreadId: 'PRRT_a' }])
    const secret = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'
    const threads = [thread('PRRT_a', [comment('4224005529', 'soporti-bot'), comment('4224005530', 'dev', secret)])]

    await saveFindingThreads(5, { readAt: READ_AT, threads }, OPTIONS)

    expect(savedThreads()[0].replies[0].body).not.toContain(secret)
  })

  it('leaves out a finding whose thread did not come back', async () => {
    mockListThreadedFindings.mockResolvedValue([{ id: 31, githubCommentId: '4224005529', githubThreadId: 'PRRT_gone' }])

    await saveFindingThreads(5, { readAt: READ_AT, threads: [] }, OPTIONS)

    expect(savedThreads()).toEqual([])
  })

  it('saves nothing for a PR without findings in a thread', async () => {
    mockListThreadedFindings.mockResolvedValue([])

    await saveFindingThreads(5, { readAt: READ_AT, threads: [] }, OPTIONS)

    expect(mockSaveThreadReading).not.toHaveBeenCalled()
  })
})

describe('readFindingThreads', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(READ_AT)
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'merged' })
    mockListThreadedFindings.mockResolvedValue([{ id: 31, githubCommentId: '4224005529', githubThreadId: 'PRRT_a' }])
    mockSaveThreadReading.mockResolvedValue(undefined)
  })

  afterEach(() => vi.useRealTimers())

  it('reads the threads of the PR, saves the state GitHub gave with them and the threads as of when the read started', async () => {
    mockListReviewThreads.mockImplementation(async () => {
      vi.setSystemTime(new Date('2027-01-01T10:00:05Z'))
      return { pullRequest: MERGED, threads: [thread('PRRT_a', [comment('4224005529', 'soporti-bot')])] }
    })

    await readFindingThreads(PULL, OPTIONS)

    expect(mockListReviewThreads).toHaveBeenCalledTimes(1)
    expect(mockListReviewThreads).toHaveBeenCalledWith('acme/shop', 7)
    expect(mockUpdateStoredPullRequest).toHaveBeenCalledTimes(1)
    expect(mockUpdateStoredPullRequest).toHaveBeenCalledWith('acme/shop', MERGED)
    expect(mockSaveThreadReading).toHaveBeenCalledTimes(1)
    expect(mockSaveThreadReading.mock.calls[0][0]).toBe(5)
    expect(mockSaveThreadReading.mock.calls[0][1].readAt).toEqual(READ_AT)
  })

  it('saves nothing when GitHub does not answer, so the next read finds everything still pending', async () => {
    mockListReviewThreads.mockRejectedValue(new Error('GitHub is down'))

    await expect(readFindingThreads(PULL, OPTIONS)).rejects.toThrow('GitHub is down')

    expect(mockUpdateStoredPullRequest).not.toHaveBeenCalled()
    expect(mockSaveThreadReading).not.toHaveBeenCalled()
  })
})

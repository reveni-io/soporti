import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockListCommentsOfReview = vi.fn()
const mockListReviewThreads = vi.fn()
vi.mock('../github/client.js', () => ({
  listCommentsOfReview: mockListCommentsOfReview,
  listReviewThreads: mockListReviewThreads,
}))

const { linkFindingThreads } = await import('./finding-threads.js')
const { renderInlineComment } = await import('./render.js')

const TARGET = { repoFullName: 'acme/shop', prNumber: 7, reviewId: 4100 }

function finding(overrides = {}) {
  return {
    path: 'src/cart.js',
    startLine: null,
    line: 11,
    anchorStartLine: null,
    severity: 'major',
    category: 'bug',
    title: 'The total ignores the discount.',
    body: 'sumItems never subtracts the discount.',
    suggestion: null,
    fixPrompt: 'Subtract the discount in sumItems.',
    lens: 'correctness',
    ...overrides,
  }
}

function githubComment(id, posted, body = renderInlineComment(posted)) {
  return { id, path: posted.path, line: posted.line, body }
}

function thread(id, ...commentIds) {
  return { id, comments: commentIds.map(databaseId => ({ databaseId, author: 'soporti', body: '' })) }
}

function logger() {
  return { log: vi.fn(), warn: vi.fn(), error: vi.fn() }
}

describe('linkFindingThreads', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockListCommentsOfReview.mockResolvedValue([])
    mockListReviewThreads.mockResolvedValue({ threads: [] })
  })

  it('links two findings on the same line each to the comment it posted and the thread that comment opened', async () => {
    const discount = finding()
    const rounding = finding({ title: 'The total is not rounded.', severity: 'minor' })
    mockListCommentsOfReview.mockResolvedValue([
      githubComment(4224005530, rounding),
      githubComment(4224005529, discount),
    ])
    mockListReviewThreads.mockResolvedValue({
      threads: [
        thread('PRRT_reply', '4224001000', '4224005529'),
        thread('PRRT_rounding', '4224005530'),
        thread('PRRT_discount', '4224005529'),
      ],
    })

    const links = await linkFindingThreads({ ...TARGET, inline: [discount, rounding] }, { logger: logger() })

    expect(mockListCommentsOfReview).toHaveBeenCalledTimes(1)
    expect(mockListCommentsOfReview).toHaveBeenCalledWith('acme/shop', 7, 4100)
    expect(mockListReviewThreads).toHaveBeenCalledTimes(1)
    expect(mockListReviewThreads).toHaveBeenCalledWith('acme/shop', 7)
    expect(links.get(discount)).toEqual({ githubCommentId: '4224005529', githubThreadId: 'PRRT_discount' })
    expect(links.get(rounding)).toEqual({ githubCommentId: '4224005530', githubThreadId: 'PRRT_rounding' })
  })

  it('gives two findings with the same text a different comment each', async () => {
    const first = finding()
    const second = finding()
    mockListCommentsOfReview.mockResolvedValue([githubComment(1, first), githubComment(2, second)])
    mockListReviewThreads.mockResolvedValue({ threads: [thread('PRRT_one', '1'), thread('PRRT_two', '2')] })

    const links = await linkFindingThreads({ ...TARGET, inline: [first, second] }, { logger: logger() })

    expect([links.get(first).githubCommentId, links.get(second).githubCommentId].sort()).toEqual(['1', '2'])
    expect(links.get(first).githubThreadId).not.toBe(links.get(second).githubThreadId)
  })

  it('matches the text GitHub stored even when it changed the line endings or the trailing spaces', async () => {
    const posted = finding()
    const stored = `${renderInlineComment(posted).replaceAll('\n', '  \r\n')}\n`
    mockListCommentsOfReview.mockResolvedValue([githubComment(7, posted, stored)])
    mockListReviewThreads.mockResolvedValue({ threads: [thread('PRRT_seven', '7')] })

    const links = await linkFindingThreads({ ...TARGET, inline: [posted] }, { logger: logger() })

    expect(links.get(posted)).toEqual({ githubCommentId: '7', githubThreadId: 'PRRT_seven' })
  })

  it('never links a comment of another file or with another text', async () => {
    const posted = finding()
    mockListCommentsOfReview.mockResolvedValue([
      githubComment(8, finding({ path: 'src/tax.js' })),
      githubComment(9, finding({ title: 'Another problem.' })),
    ])

    const links = await linkFindingThreads({ ...TARGET, inline: [posted] }, { logger: logger() })

    expect(links.has(posted)).toBe(false)
  })

  it('keeps the comment without a thread when the thread is not among the ones GitHub listed', async () => {
    const posted = finding()
    mockListCommentsOfReview.mockResolvedValue([githubComment(4224005529, posted)])
    mockListReviewThreads.mockResolvedValue({ threads: [thread('PRRT_unknown', null)] })

    const links = await linkFindingThreads({ ...TARGET, inline: [posted] }, { logger: logger() })

    expect(links.get(posted)).toEqual({ githubCommentId: '4224005529', githubThreadId: null })
  })

  it('links nothing and logs why when GitHub cannot list the comments', async () => {
    const log = logger()
    mockListCommentsOfReview.mockRejectedValue(new Error('Bad gateway'))

    const links = await linkFindingThreads({ ...TARGET, inline: [finding()] }, { logger: log })

    expect(links.size).toBe(0)
    expect(log.warn).toHaveBeenCalledTimes(1)
    expect(log.warn).toHaveBeenCalledWith(
      '[review] Could not link the findings of acme/shop#7 to their GitHub threads (Bad gateway); saving them without ids'
    )
  })

  it('asks GitHub nothing when the review posted no comment', async () => {
    const links = await linkFindingThreads({ ...TARGET, inline: [] }, { logger: logger() })

    expect(links.size).toBe(0)
    expect(mockListCommentsOfReview).not.toHaveBeenCalled()
    expect(mockListReviewThreads).not.toHaveBeenCalled()
  })
})

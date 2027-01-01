import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../github/client.js', () => ({
  listIssueComments: vi.fn(),
  listPullRequestReviews: vi.fn(),
  listReviewComments: vi.fn(),
  listReviewThreads: vi.fn(),
}))
vi.mock('../db/pr-reviews.js', () => ({ updateStoredPullRequest: vi.fn() }))
vi.mock('../db/recovered-reviews.js', () => ({ saveRecoveredPullRequest: vi.fn() }))
vi.mock('./thread-reading.js', () => ({ saveFindingThreads: vi.fn() }))
vi.mock('./pr-changes.js', () => ({ countCommitsSinceReview: vi.fn() }))

const { listIssueComments, listPullRequestReviews, listReviewComments, listReviewThreads } =
  await import('../github/client.js')
const { updateStoredPullRequest } = await import('../db/pr-reviews.js')
const { saveRecoveredPullRequest } = await import('../db/recovered-reviews.js')
const { saveFindingThreads } = await import('./thread-reading.js')
const { countCommitsSinceReview } = await import('./pr-changes.js')
const { renderInlineComment } = await import('./render.js')
const { recoverPullRequest } = await import('./recovered-pull-request.js')

const REVIEWER = 'soporti-bot'
const SINCE = new Date('2026-12-01T00:00:00Z')
const UNTIL = new Date('2027-01-01T12:00:00Z')
const FOOTER = '<sub>Automated review by Soporti</sub>'
const FIRST_SHA = 'aaaaaaa1111111111111111111111111111111aa'
const LAST_SHA = 'bbbbbbb2222222222222222222222222222222bb'
const PULL_REQUEST = {
  number: 7,
  title: 'Fix the checkout total',
  state: 'closed',
  created_at: '2026-12-02T09:00:00Z',
  updated_at: '2026-12-20T10:00:00Z',
  merged_at: '2026-12-20T10:00:00Z',
  closed_at: '2026-12-20T10:00:00Z',
  additions: 12,
  deletions: 3,
  changed_files: 2,
  head: { ref: 'fix/checkout-total', sha: LAST_SHA },
}
const THREADS = [{ id: 'PRRT_1', isResolved: true, resolvedBy: 'dana', hasAllComments: true, comments: [] }]
const WALKTHROUGH = [
  '<!-- soporti:walkthrough -->\n## 📝 Walkthrough',
  'Sums the items before validating.',
  '**Merge risk:** 🟠 Medium · The total goes negative.\n**Estimated review effort:** 🎯 2 (Simple) · ⏱️ ~15 minutes',
  '<sub>Last reviewed commit: `bbbbbbb` · updated on every review</sub>',
].join('\n\n')

function githubReview(id, submittedAt, overrides = {}) {
  return {
    id,
    user: { login: REVIEWER },
    state: 'COMMENTED',
    body: `**Actionable comments posted: 1** · 🟠 1 major\n\n${FOOTER}`,
    commit_id: FIRST_SHA,
    submitted_at: submittedAt,
    html_url: `https://github.com/acme/shop/pull/7#pullrequestreview-${id}`,
    ...overrides,
  }
}

function findingComment(id, overrides = {}) {
  const body = renderInlineComment({
    path: 'src/checkout.js',
    startLine: null,
    line: 11,
    anchorStartLine: null,
    severity: 'major',
    category: 'bug',
    title: 'The total goes negative on refunds.',
    body: 'sumItems subtracts refunds.',
    suggestion: null,
    fixPrompt: 'Clamp the total to zero.',
  })

  return {
    id,
    pull_request_review_id: 101,
    in_reply_to_id: null,
    user: { login: REVIEWER },
    path: 'src/checkout.js',
    body,
    ...overrides,
  }
}

const REVIEWS = [
  githubReview(100, '2026-11-28T10:00:00Z'),
  githubReview(101, '2026-12-03T10:00:00Z'),
  githubReview(102, '2026-12-04T10:00:00Z', { body: '' }),
  githubReview(103, '2026-12-05T10:00:00Z', { user: { login: 'dana' } }),
  githubReview(104, '2026-12-06T10:00:00Z', { body: `Something else\n\n${FOOTER}` }),
  githubReview(105, '2026-12-08T10:00:00Z', {
    state: 'APPROVED',
    body: `✅ **Approved**: trivial change, safe to merge\n\n${FOOTER}`,
    commit_id: LAST_SHA,
  }),
  githubReview(106, '2026-12-09T10:00:00Z', { state: 'PENDING' }),
]
const COMMENTS = [
  findingComment(9001),
  findingComment(9002, { in_reply_to_id: 9001, body: 'Fixed, thanks.' }),
  findingComment(9003, { user: { login: 'dana' } }),
  findingComment(9004, { body: 'Not a finding.' }),
  findingComment(9005, { pull_request_review_id: 999 }),
  findingComment(9006, { body: '**🐛 Bug** | **🟣 Urgent**\n\n**Cannot be read.**' }),
]

const logger = { error: vi.fn() }
const OPTIONS = { reviewerLogin: REVIEWER, since: SINCE, until: UNTIL, logger }

beforeEach(() => {
  vi.clearAllMocks()
  listPullRequestReviews.mockResolvedValue(REVIEWS)
  listReviewComments.mockResolvedValue(COMMENTS)
  listIssueComments.mockResolvedValue([
    { user: { login: 'dana' }, body: 'Looks good' },
    { user: { login: REVIEWER }, body: WALKTHROUGH },
  ])
  listReviewThreads.mockResolvedValue({ pullRequest: {}, threads: THREADS })
  countCommitsSinceReview.mockResolvedValue()
  saveRecoveredPullRequest.mockResolvedValue({
    pullRequestId: 5,
    deferred: false,
    reviews: 2,
    completed: 0,
    findings: 1,
  })
})

describe('recoverPullRequest', () => {
  it('saves the reviews of soporti published in the window, the findings of their threads and the walkthrough of the last one', async () => {
    const counts = await recoverPullRequest({ repoFullName: 'acme/shop', pullRequest: PULL_REQUEST }, OPTIONS)

    expect(counts).toEqual({
      deferred: false,
      reviews: 2,
      completed: 0,
      findings: 1,
      skippedReviews: 1,
      skippedFindings: 1,
    })
    expect(saveRecoveredPullRequest).toHaveBeenCalledTimes(1)

    const [pullRequest, reviews] = saveRecoveredPullRequest.mock.calls[0]

    expect(pullRequest).toEqual({ repoFullName: 'acme/shop', prNumber: 7, title: 'Fix the checkout total' })
    expect(reviews.map(review => review.githubReviewId)).toEqual(['101', '105'])
    expect(reviews[0]).toMatchObject({
      reviewUrl: 'https://github.com/acme/shop/pull/7#pullrequestreview-101',
      publishedAt: new Date('2026-12-03T10:00:00Z'),
      headSha: FIRST_SHA,
      approved: false,
      kind: null,
      textFindings: 0,
      summary: null,
      risk: null,
      effort: null,
      skippedFindings: 1,
    })
    expect(reviews[0].findings).toEqual([
      expect.objectContaining({
        githubCommentId: '9001',
        severity: 'major',
        title: 'The total goes negative on refunds.',
      }),
    ])
    expect(reviews[1]).toMatchObject({
      approved: true,
      findings: [],
      summary: 'Sums the items before validating.',
      risk: 'medium',
      effort: 2,
    })
  })

  it('updates the pull request and reads its threads after saving, as the reviewer of soporti', async () => {
    await recoverPullRequest({ repoFullName: 'acme/shop', pullRequest: PULL_REQUEST }, OPTIONS)

    expect(updateStoredPullRequest).toHaveBeenCalledWith('acme/shop', PULL_REQUEST)
    expect(listReviewThreads).toHaveBeenCalledWith('acme/shop', 7)
    expect(saveFindingThreads).toHaveBeenCalledTimes(1)
    expect(saveFindingThreads).toHaveBeenCalledWith(
      5,
      { readAt: expect.any(Date), threads: THREADS },
      { reviewerLogin: REVIEWER }
    )
  })

  it('counts the commits since the last review when it saved a new one, and goes on when that fails', async () => {
    countCommitsSinceReview.mockRejectedValue(new Error('No commit found for the ref'))

    await recoverPullRequest({ repoFullName: 'acme/shop', pullRequest: PULL_REQUEST }, OPTIONS)

    expect(countCommitsSinceReview).toHaveBeenCalledTimes(1)
    expect(countCommitsSinceReview).toHaveBeenCalledWith(5, { repoFullName: 'acme/shop', pr: PULL_REQUEST })
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(saveFindingThreads).toHaveBeenCalledTimes(1)
  })

  it('leaves the commits since the last review alone when every review was already saved', async () => {
    saveRecoveredPullRequest.mockResolvedValue({
      pullRequestId: 5,
      deferred: false,
      reviews: 0,
      completed: 2,
      findings: 0,
    })

    await recoverPullRequest({ repoFullName: 'acme/shop', pullRequest: PULL_REQUEST }, OPTIONS)

    expect(countCommitsSinceReview).not.toHaveBeenCalled()
  })

  it('keeps the walkthrough away from a review that is not the last one of the pull request', async () => {
    await recoverPullRequest(
      { repoFullName: 'acme/shop', pullRequest: PULL_REQUEST },
      { ...OPTIONS, until: new Date('2026-12-07T00:00:00Z') }
    )

    const [, reviews] = saveRecoveredPullRequest.mock.calls[0]

    expect(reviews.map(review => review.githubReviewId)).toEqual(['101'])
    expect(reviews[0]).toMatchObject({ summary: null, risk: null, effort: null })
    expect(listIssueComments).not.toHaveBeenCalled()
  })

  it('logs a walkthrough it cannot read without its text and saves the last review without it', async () => {
    listIssueComments.mockResolvedValue([
      { user: { login: REVIEWER }, body: '<!-- soporti:walkthrough -->\n## 📝 Walkthrough\n\nSecret ghp_' },
    ])

    await recoverPullRequest({ repoFullName: 'acme/shop', pullRequest: PULL_REQUEST }, OPTIONS)

    expect(saveRecoveredPullRequest.mock.calls[0][1][1]).toMatchObject({ summary: null, risk: null, effort: null })
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      '[review] Could not read the walkthrough of acme/shop#7: unknown merge risk'
    )
  })

  it('keeps the walkthrough away when it describes another commit', async () => {
    listIssueComments.mockResolvedValue([
      { user: { login: REVIEWER }, body: WALKTHROUGH.replace('bbbbbbb', 'ccccccc') },
    ])

    await recoverPullRequest({ repoFullName: 'acme/shop', pullRequest: PULL_REQUEST }, OPTIONS)

    expect(saveRecoveredPullRequest.mock.calls[0][1][1]).toMatchObject({ summary: null, risk: null, effort: null })
  })

  it('touches nothing else while a review of the pull request is unfinished', async () => {
    saveRecoveredPullRequest.mockResolvedValue({ pullRequestId: 5, deferred: true })

    const counts = await recoverPullRequest({ repoFullName: 'acme/shop', pullRequest: PULL_REQUEST }, OPTIONS)

    expect(counts).toMatchObject({ deferred: true, reviews: 0, findings: 0 })
    expect(updateStoredPullRequest).not.toHaveBeenCalled()
    expect(listReviewThreads).not.toHaveBeenCalled()
  })

  it('saves nothing when no review of soporti can be read in the window, and counts the unreadable ones', async () => {
    listPullRequestReviews.mockResolvedValue([REVIEWS[0], REVIEWS[2], REVIEWS[4]])

    const counts = await recoverPullRequest({ repoFullName: 'acme/shop', pullRequest: PULL_REQUEST }, OPTIONS)

    expect(counts).toMatchObject({ reviews: 0, findings: 0, skippedReviews: 1, skippedFindings: 0 })
    expect(listReviewComments).not.toHaveBeenCalled()
    expect(saveRecoveredPullRequest).not.toHaveBeenCalled()
  })

  it('does not read the threads when no recovered review has a finding in one', async () => {
    listReviewComments.mockResolvedValue([])

    await recoverPullRequest({ repoFullName: 'acme/shop', pullRequest: PULL_REQUEST }, OPTIONS)

    expect(saveRecoveredPullRequest).toHaveBeenCalledTimes(1)
    expect(listReviewThreads).not.toHaveBeenCalled()
  })
})

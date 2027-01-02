import { describe, it, expect, vi, beforeEach } from 'vitest'
import { REVIEW_TURN_LIMIT_ERROR } from '../constants.js'

const mockGetPullRequest = vi.fn()
const mockListPullRequestFiles = vi.fn()
const mockCompareCommits = vi.fn()
const mockCreatePullRequestReview = vi.fn()
const mockCreateIssueComment = vi.fn()
const mockListIssueComments = vi.fn()
const mockUpdateIssueComment = vi.fn()
const mockCreateIssueReaction = vi.fn()
const mockDeleteIssueReaction = vi.fn()
const mockUpdateReviewComment = vi.fn()
const mockResolveReviewThread = vi.fn()
const mockListCommentsOfReview = vi.fn()
const mockListReviewThreads = vi.fn()
const mockRunReviewTeam = vi.fn()
const mockAcquire = vi.fn()
const mockRelease = vi.fn()

vi.mock('../github/client.js', () => ({
  getPullRequest: mockGetPullRequest,
  listPullRequestFiles: mockListPullRequestFiles,
  compareCommits: mockCompareCommits,
  createPullRequestReview: mockCreatePullRequestReview,
  createIssueComment: mockCreateIssueComment,
  listIssueComments: mockListIssueComments,
  updateIssueComment: mockUpdateIssueComment,
  createIssueReaction: mockCreateIssueReaction,
  deleteIssueReaction: mockDeleteIssueReaction,
  updateReviewComment: mockUpdateReviewComment,
  resolveReviewThread: mockResolveReviewThread,
  listCommentsOfReview: mockListCommentsOfReview,
  listReviewThreads: mockListReviewThreads,
}))

vi.mock('./team.js', () => ({
  runReviewTeam: mockRunReviewTeam,
}))

const mockVerifyFindings = vi.fn()
vi.mock('./verify.js', () => ({
  verifyFindings: mockVerifyFindings,
}))

const mockBuildReviewToolkit = vi.fn(async ({ repoFullName, rootPath, overviewTools }) => ({
  repoTools: [{ name: 'get_file_contents', repoFullName, rootPath }],
  dataTools: [{ name: 'query_database' }],
  overviewTools,
}))
vi.mock('./agent.js', () => ({ buildReviewToolkit: mockBuildReviewToolkit }))

const mockLoadReviewHistory = vi.fn()
vi.mock('./history.js', () => ({
  loadReviewHistory: mockLoadReviewHistory,
}))

const mockLoadCiStatus = vi.fn()
vi.mock('./ci-status.js', () => ({
  loadCiStatus: mockLoadCiStatus,
}))

const mockLoadStandards = vi.fn()
vi.mock('./standards.js', async importOriginal => ({
  ...(await importOriginal()),
  loadStandards: mockLoadStandards,
}))

const mockLoadSpec = vi.fn()
vi.mock('./spec.js', () => ({
  loadSpec: mockLoadSpec,
}))

const mockDecideAutoApprove = vi.fn()
const mockBuildReviewGuards = vi.fn()
vi.mock('./auto-approve.js', () => ({
  buildReviewGuards: mockBuildReviewGuards,
  decideAutoApprove: mockDecideAutoApprove,
}))
mockDecideAutoApprove.mockImplementation(({ todayEvent }) => ({ event: todayEvent, autoApprove: null }))
mockBuildReviewGuards.mockResolvedValue({ tools: [], checks: [] })

const mockReadSuggestion = vi.fn(() => null)
const mockBuildReviewerSuggestion = vi.fn(() => ({ tool: { name: 'suggest_reviewer' }, read: mockReadSuggestion }))
vi.mock('./reviewer-suggestions.js', () => ({ buildReviewerSuggestion: mockBuildReviewerSuggestion }))

const mockAcquireWorktree = vi.fn()
const mockWorktreeRelease = vi.fn()
const mockGitDiffAt = vi.fn()

vi.mock('../repo-pool/index.js', () => ({
  pool: {
    acquire: (...args) => mockAcquire(...args),
    acquireWorktree: (...args) => mockAcquireWorktree(...args),
  },
  gitDiffAt: (...args) => mockGitDiffAt(...args),
}))

const mockStat = vi.fn()
const mockReadFile = vi.fn()
vi.mock('node:fs/promises', () => ({ stat: mockStat, readFile: mockReadFile }))

const mockUpdateRunningReview = vi.fn()
const mockCompleteRunningReview = vi.fn()
const mockUpdateStoredPullRequest = vi.fn()
vi.mock('../db/pr-reviews.js', () => ({
  updateRunningReview: mockUpdateRunningReview,
  completeRunningReview: mockCompleteRunningReview,
  updateStoredPullRequest: mockUpdateStoredPullRequest,
}))

const mockSaveReviewFindings = vi.fn()
const mockSaveCheckedFixes = vi.fn()
vi.mock('../db/pr-review-findings.js', () => ({
  saveReviewFindings: mockSaveReviewFindings,
  saveCheckedFixes: mockSaveCheckedFixes,
}))

const mockSaveFindingThreads = vi.fn()
vi.mock('./thread-reading.js', () => ({ saveFindingThreads: mockSaveFindingThreads }))

const { runReview } = await import('./reviewer.js')

const REVIEW_RUN = { id: 40, attempt: 1 }
const REVIEW_URL = 'https://github.com/acme/shop/pull/7#pullrequestreview-1'
const REVIEW_MODEL_ID = 'claude-haiku-5-5'
const ABORT_SETTLE_MS = 20
const PROGRESS_WRITE_SETTLE_MS = 5
const TURN_LIMIT_ERROR = Object.assign(new Error('turns'), { code: REVIEW_TURN_LIMIT_ERROR, maxTurns: 50 })
const GITHUB_ERROR = Object.assign(new Error('Bad gateway'), { name: 'HttpError', status: 502 })
const COULD_NOT_COMPLETE_RE = /could not complete/i

const PATCH = [
  '@@ -8,4 +10,5 @@ function checkout() {',
  ' const cart = getCart()',
  '-const total = sum(cart)',
  '+const total = sumItems(cart)',
  '+validate(total)',
  ' return total',
].join('\n')

function trigger() {
  return {
    kind: 'review_requested',
    repoFullName: 'acme-io/app',
    prNumber: 7,
    headSha: 'deadbeef',
    baseRef: 'main',
    title: 'Fix totals',
    body: 'desc',
    authorLogin: 'dev',
    draft: false,
    changedLines: 3,
    dedupeKey: 'acme-io/app#7@deadbeef',
  }
}

const silentLogger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

function prData(overrides = {}) {
  return {
    state: 'open',
    title: 'Fix totals',
    body: 'desc',
    draft: false,
    user: { login: 'dev' },
    head: { sha: 'deadbeef', ref: 'fix/totals' },
    base: { ref: 'main', sha: 'base0001' },
    additions: 2,
    deletions: 1,
    ...overrides,
  }
}

const WALKTHROUGH_MARKER = '<!-- soporti:walkthrough -->'

function finding(overrides = {}) {
  return {
    path: 'src/checkout.js',
    startLine: null,
    line: 11,
    severity: 'major',
    category: 'bug',
    title: 'sumItems throws on an empty cart.',
    body: 'sumItems may throw on an empty cart',
    suggestion: null,
    fixPrompt: 'Return 0 from sumItems for an empty cart.',
    ...overrides,
  }
}

function overviewOutput(overrides = {}) {
  return {
    walkthrough: 'Recomputes the checkout total from the cart items.',
    changes: [{ label: 'Checkout', files: ['src/checkout.js'], summary: 'Sums the items.' }],
    effort: 2,
    reviewMinutes: 10,
    diagram: null,
    previousFindings: null,
    fixedThreads: [],
    verdict: 'comment',
    ...overrides,
  }
}

function pass(lens, overrides = {}) {
  return { lens, status: 'completed', wrappedUp: false, note: null, ...overrides }
}

const PASSES = [pass('overview'), pass('correctness', { note: 'No bugs.' }), pass('security', { note: 'No holes.' })]

function reviewed({ findings = [], passes = PASSES, ...overview } = {}, reviewedPaths = ['src/checkout.js']) {
  return { overview: overviewOutput(overview), candidates: findings, passes, reviewedPaths: new Set(reviewedPaths) }
}

function unchecked(proposed) {
  return { proposed, finding: proposed, votes: [], dropReason: null }
}

function verified(findings, stats = {}) {
  return {
    findings,
    outcomes: findings.map(unchecked),
    stats: {
      proposed: findings.length,
      confirmed: findings.length,
      raised: 0,
      downgraded: 0,
      dropped: 0,
      unverified: 0,
      skipped: 0,
      unanimous: findings.length,
      split: 0,
      ...stats,
    },
  }
}

function teamCall() {
  return mockRunReviewTeam.mock.calls[0][0]
}

function postedReview(call = 0) {
  return mockCreatePullRequestReview.mock.calls[call][2]
}

function postedWalkthrough() {
  return mockCreateIssueComment.mock.calls.find(([, , body]) => body.startsWith(WALKTHROUGH_MARKER))?.[2]
}

function setupHappyPath({ verdict = 'comment', findings = [], pr = prData(), reviewedPaths } = {}) {
  mockGetPullRequest.mockResolvedValue(pr)
  mockListPullRequestFiles.mockResolvedValue([
    { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
  ])
  mockAcquire.mockResolvedValue({ localPath: '/tmp/x', release: mockRelease })
  mockAcquireWorktree.mockResolvedValue({ localPath: '/tmp/wt-pr-7', release: mockWorktreeRelease })
  mockLoadStandards.mockResolvedValue({ documents: [], notInlined: [] })
  mockLoadSpec.mockResolvedValue({ configured: false, stories: [] })
  mockGitDiffAt.mockResolvedValue('@@ -0,0 +1 @@\n+local')
  mockRunReviewTeam.mockResolvedValue(reviewed({ verdict, findings }, reviewedPaths))
  mockVerifyFindings.mockImplementation(async proposed => verified(proposed))
  mockCreatePullRequestReview.mockResolvedValue({ id: 1 })
  mockCreateIssueComment.mockResolvedValue({ id: 50 })
  mockListIssueComments.mockResolvedValue([])
  mockUpdateIssueComment.mockResolvedValue({ id: 50 })
  mockCreateIssueReaction.mockResolvedValue({ id: 9001, content: 'eyes' })
  mockDeleteIssueReaction.mockResolvedValue(undefined)
  mockStat.mockRejectedValue(new Error('ENOENT'))
  mockReadFile.mockRejectedValue(new Error('ENOENT'))
  mockCompareCommits.mockResolvedValue({ status: 'ahead', files: [], mergeBaseSha: 'merge000' })
  mockLoadReviewHistory.mockResolvedValue(null)
  mockLoadCiStatus.mockResolvedValue(null)
  mockUpdateReviewComment.mockResolvedValue({})
  mockResolveReviewThread.mockResolvedValue(undefined)
}

function reReviewHistory(changes = { status: 'incremental', files: [] }, openThreads = []) {
  return {
    lastReviewedSha: 'abc1234def',
    ownReviews: [],
    ownThreads: [],
    openThreads,
    humanReviews: [],
    humanThreads: [],
    conversation: [],
    changes,
  }
}

describe('runReview', () => {
  beforeEach(() => vi.clearAllMocks())

  it('posts a COMMENT review with anchored findings inline and the rest in the body', async () => {
    setupHappyPath({
      verdict: 'comment',
      findings: [
        finding(),
        finding({ line: 500, severity: 'minor', category: 'standards', title: 'Adds a code comment.' }),
      ],
    })

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    const [repo, prNumber, review] = mockCreatePullRequestReview.mock.calls[0]
    expect(repo).toBe('acme-io/app')
    expect(prNumber).toBe(7)
    expect(review.event).toBe('COMMENT')
    expect(review.commitId).toBe('deadbeef')
    expect(review.comments).toEqual([
      {
        path: 'src/checkout.js',
        line: 11,
        side: 'RIGHT',
        body: expect.stringMatching(
          /^\*\*🐛 Bug\*\* \| \*\*🟠 Major\*\*\n\n\*\*sumItems throws on an empty cart\.\*\*/
        ),
      },
    ])
    expect(review.body.split('\n')[0]).toBe('**Actionable comments posted: 1** · 🟠 1 major · 🟡 1 minor')
    expect(review.body).toContain('<summary>⚠️ Outside diff range comments (1)</summary>')
    expect(review.body).toContain('`500`: **📏 Standards** | **🟡 Minor**\n\n**Adds a code comment.**')
  })

  it('anchors a multi-line finding to its range with a committable suggestion', async () => {
    setupHappyPath({
      findings: [
        finding({ startLine: 10, line: 12, suggestion: 'const cart = getCart()\nconst total = sumItems(cart)' }),
      ],
    })

    await runReview(trigger(), { logger: silentLogger })

    const [comment] = postedReview().comments
    expect(comment).toEqual(
      expect.objectContaining({ path: 'src/checkout.js', start_line: 10, start_side: 'RIGHT', line: 12, side: 'RIGHT' })
    )
    expect(comment.body).toContain('```suggestion\nconst cart = getCart()\nconst total = sumItems(cart)\n```')
  })

  it('falls back to a single-line comment with a proposed fix when the range leaves the hunk', async () => {
    setupHappyPath({ findings: [finding({ startLine: 3, line: 12, suggestion: 'const total = 0' })] })

    await runReview(trigger(), { logger: silentLogger })

    const [comment] = postedReview().comments
    expect(comment).toEqual(expect.objectContaining({ line: 12, side: 'RIGHT' }))
    expect(comment).not.toHaveProperty('start_line')
    expect(comment.body).toContain('<summary>🛠️ Proposed fix</summary>')
    expect(comment.body).not.toContain('```suggestion')
  })

  it('never posts a nit inline, even on a commentable line', async () => {
    setupHappyPath({ findings: [finding({ severity: 'nit', line: 12, title: 'Rename total.' })] })

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.comments).toEqual([])
    expect(review.body.split('\n')[0]).toBe('**Actionable comments posted: 0**')
    expect(review.body).toContain('<summary>🧹 Nitpick comments (1)</summary>')
    expect(review.body).toContain('`12`: **🐛 Bug** | **🔵 Nit**\n\n**Rename total.**')
  })

  it('posts an APPROVE review when the agent approves without blocking findings', async () => {
    setupHappyPath({ verdict: 'approve', findings: [] })

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview.mock.calls[0][2].event).toBe('APPROVE')
  })

  it('gives the overview ask_guard and lets what the guards answered decide the event', async () => {
    const askGuard = { name: 'ask_guard' }
    const guardChecks = [{ guard: 'GitHub Review PR', status: 'checked', review: { rows: [] } }]
    mockBuildReviewGuards.mockResolvedValueOnce({ tools: [askGuard], checks: guardChecks })
    const check = { guard: 'GitHub Review PR', answered: true, setVersion: 9, minConfidence: 0.75, rows: [] }
    const autoApprove = { approve: true, byGuards: true, lowRisk: true, checks: [check] }
    mockDecideAutoApprove.mockReturnValueOnce({ event: 'APPROVE', autoApprove })
    setupHappyPath({ verdict: 'comment', findings: [] })

    await runReview(trigger(), { logger: silentLogger })

    const [guardsContext] = mockBuildReviewGuards.mock.calls[0]
    expect(guardsContext.pullRequest).toEqual({
      repoFullName: 'acme-io/app',
      prNumber: 7,
      title: 'Fix totals',
      body: 'desc',
      baseRef: 'main',
    })
    expect(guardsContext.files.map(file => file.filename)).toEqual(['src/checkout.js'])
    expect(teamCall().toolkit.overviewTools).toEqual([askGuard, { name: 'suggest_reviewer' }])
    expect(mockDecideAutoApprove).toHaveBeenCalledTimes(1)
    expect(mockDecideAutoApprove).toHaveBeenCalledWith({ todayEvent: 'COMMENT', lowRisk: true, guardChecks })
    const posted = mockCreatePullRequestReview.mock.calls[0][2]
    expect(posted.event).toBe('APPROVE')
    expect(posted.body).toContain('✅ Guards · no warnings')
    expect(posted.body).toMatch(/\*\*Passes:\*\* .*, guards \(GitHub Review PR\)/)
  })

  it('downgrades an approve to COMMENT when a critical or major finding exists', async () => {
    setupHappyPath({ verdict: 'approve', findings: [finding()] })

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview.mock.calls[0][2].event).toBe('COMMENT')
  })

  it('falls back to a body-only review that lists the actionable findings when GitHub rejects the inline comments', async () => {
    setupHappyPath({ verdict: 'comment', findings: [finding()] })
    mockCreatePullRequestReview
      .mockRejectedValueOnce(Object.assign(new Error('Validation Failed'), { status: 422 }))
      .mockResolvedValueOnce({ id: 2 })

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(2)
    const second = postedReview(1)
    expect(second.comments).toBeUndefined()
    expect(second.body.split('\n')[0]).toBe('**Actionable comments posted: 1** · 🟠 1 major')
    expect(second.body).toContain('<details open>\n<summary>💬 Actionable comments (1)</summary>')
    expect(second.body).toContain('`11`: **🐛 Bug** | **🟠 Major**\n\n**sumItems throws on an empty cart.**')
    expect(second.body).toContain('Actionable comments:\nIn @src/checkout.js:\n- At line 11: Return 0 from sumItems')
  })

  it('never approves when the reviewer did not read the diff of a changed source file', async () => {
    setupHappyPath({ verdict: 'approve', findings: [] })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'src/cart.js', status: 'modified', additions: 4, deletions: 0, patch: PATCH },
    ])

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.event).toBe('COMMENT')
    expect(review.body).toContain('> ⚠️ **Partial review**: 1 file(s) were not reviewed')
    expect(review.body).toContain('<summary>⚠️ Files not reviewed (1)</summary>\n\n- `src/cart.js`\n')
    expect(review.body).toContain('<summary>📒 Files reviewed (1)</summary>\n\n- `src/checkout.js`\n')
  })

  it('approves a PR whose only unread changes are generated files', async () => {
    setupHappyPath({ verdict: 'approve', findings: [] })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'package-lock.json', status: 'modified', additions: 5000, deletions: 4000, patch: undefined },
      { filename: 'server/drizzle/meta/0007_snapshot.json', status: 'added', additions: 900, deletions: 0 },
    ])

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.event).toBe('APPROVE')
    expect(review.body).not.toMatch(/Partial review|Files not reviewed/)
    expect(review.body).toContain('<summary>⏭️ Files skipped (2)</summary>')
  })

  it('reviews a PR over 4000 changed lines in full when the reviewer reads every diff', async () => {
    const files = Array.from({ length: 6 }, (_, i) => ({
      filename: `src/module-${i}.js`,
      status: 'added',
      additions: 1000,
      deletions: 0,
      patch: '@@ -0,0 +1,1000 @@\n+x',
    }))
    setupHappyPath({ verdict: 'approve', findings: [], reviewedPaths: files.map(file => file.filename) })
    mockListPullRequestFiles.mockResolvedValue(files)

    await runReview(trigger(), { logger: silentLogger })

    expect(mockRunReviewTeam).toHaveBeenCalledTimes(1)
    expect(teamCall().files.map(file => file.filename)).toEqual(files.map(file => file.filename))
    const review = postedReview()
    expect(review.event).toBe('APPROVE')
    expect(review.body).not.toMatch(/Partial review|Files not reviewed/)
  })

  it('hands every changed file to the agent, flagged as generated or not', async () => {
    setupHappyPath()
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'yarn.lock', status: 'modified', additions: 30, deletions: 2, patch: '@@ -1 +1 @@' },
    ])

    await runReview(trigger(), { logger: silentLogger })

    expect(teamCall().files).toEqual([
      expect.objectContaining({ filename: 'src/checkout.js', generated: false, empty: false }),
      expect.objectContaining({ filename: 'yarn.lock', generated: true, empty: false }),
    ])
  })

  it('treats the linguist-generated paths of the checkout .gitattributes as generated', async () => {
    setupHappyPath({ verdict: 'approve', findings: [] })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'api/schema.pb.go', status: 'modified', additions: 300, deletions: 120, patch: PATCH },
    ])
    mockReadFile.mockResolvedValue('*.pb.go linguist-generated=true\n')

    await runReview(trigger(), { logger: silentLogger })

    expect(mockReadFile).toHaveBeenCalledWith('/tmp/wt-pr-7/.gitattributes', 'utf-8')
    expect(teamCall().files[1]).toEqual(expect.objectContaining({ filename: 'api/schema.pb.go', generated: true }))
    expect(mockCreatePullRequestReview.mock.calls[0][2].event).toBe('APPROVE')
  })

  it('anchors findings on any file with a patch, not only the ones that once fit a budget', async () => {
    setupHappyPath({
      findings: [finding({ path: 'src/cart.js', severity: 'minor' })],
      reviewedPaths: ['src/checkout.js', 'src/cart.js'],
    })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'src/cart.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
    ])

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview.mock.calls[0][2].comments).toEqual([
      expect.objectContaining({ path: 'src/cart.js', line: 11, side: 'RIGHT' }),
    ])
  })

  it('resolves the merge base so the agent can diff patch-less files in the PR-head checkout', async () => {
    setupHappyPath()
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'db/seed.sql', status: 'modified', additions: 9000, deletions: 0 },
    ])

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCompareCommits).toHaveBeenCalledTimes(1)
    expect(mockCompareCommits).toHaveBeenCalledWith('acme-io/app', 'base0001', 'deadbeef')
    expect(mockRunReviewTeam).toHaveBeenCalledWith(
      expect.objectContaining({ rootPath: '/tmp/wt-pr-7', diffBaseSha: 'merge000' })
    )
  })

  it('loads the diff of a patch-less file from the PR-head checkout once, for the reviewer and the verifier', async () => {
    setupHappyPath({
      findings: [finding({ path: 'db/seed.sql', line: 1, title: 'Drops the orders table.', body: 'drops a table' })],
      reviewedPaths: ['src/checkout.js', 'db/seed.sql'],
    })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'db/seed.sql', status: 'modified', additions: 9000, deletions: 0 },
      { filename: 'yarn.lock', status: 'modified', additions: 9000, deletions: 0 },
    ])
    mockGitDiffAt.mockResolvedValue('@@ -0,0 +1 @@\n+drop table orders;\n')

    await runReview(trigger(), { logger: silentLogger })

    expect(mockGitDiffAt).toHaveBeenCalledTimes(1)
    expect(mockGitDiffAt).toHaveBeenCalledWith('/tmp/wt-pr-7', 'db/seed.sql', { baseSha: 'merge000' })
    const { files } = teamCall()
    expect(files[1]).toEqual(
      expect.objectContaining({ filename: 'db/seed.sql', patch: '@@ -0,0 +1 @@\n+drop table orders;\n' })
    )
    expect(files[2]).toEqual(expect.objectContaining({ filename: 'yarn.lock', generated: true }))
    expect(files[2].patch).toBeUndefined()
    expect(mockVerifyFindings.mock.calls[0][1].files).toBe(files)
    const review = postedReview()
    expect(review.comments).toEqual([])
    expect(review.body).toContain('<summary>db/seed.sql (1)</summary><blockquote>\n\n`1`: **🐛 Bug** | **🟠 Major**')
  })

  it('skips a minified data file as generated once its local diff shows multi-megabyte lines', async () => {
    setupHappyPath({ verdict: 'approve', findings: [] })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'apps/integrations/shopify/tests/shopify_schema.json', status: 'added', additions: 7, deletions: 0 },
    ])
    mockGitDiffAt.mockResolvedValue(`@@ -0,0 +1 @@\n+{"data":{"__schema":${'x'.repeat(4_000_000)}}}\n`)

    await runReview(trigger(), { logger: silentLogger })

    const schema = teamCall().files[1]
    expect(schema).toEqual(
      expect.objectContaining({ filename: 'apps/integrations/shopify/tests/shopify_schema.json', generated: true })
    )
    expect(teamCall().sharedContext.text).toContain(
      '- apps/integrations/shopify/tests/shopify_schema.json (added, +7/-0, generated)'
    )
    expect(teamCall().sharedContext.inlinedPaths).toEqual(['src/checkout.js'])
    const review = postedReview()
    expect(review.event).toBe('APPROVE')
    expect(review.body).not.toMatch(/Partial review|Files not reviewed/)
    expect(review.body).toContain('<summary>⏭️ Files skipped (1)</summary>')
  })

  it('leaves a file for get_file_diff when its local diff fails', async () => {
    setupHappyPath()
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'db/seed.sql', status: 'modified', additions: 9000, deletions: 0 },
    ])
    mockGitDiffAt.mockRejectedValue(new Error('Could not fetch the base commit merge000.'))
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

    await runReview(trigger(), { logger })

    expect(teamCall().files[1].patch).toBeUndefined()
    expect(mockRunReviewTeam).toHaveBeenCalledWith(expect.objectContaining({ diffBaseSha: 'merge000' }))
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Could not diff db/seed.sql locally'))
    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
  })

  it('compares against the base branch name when GitHub gives no base sha', async () => {
    setupHappyPath({ pr: prData({ base: { ref: 'main' } }) })
    mockListPullRequestFiles.mockResolvedValue([{ filename: 'db/seed.sql', status: 'modified', additions: 9000 }])

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCompareCommits).toHaveBeenCalledWith('acme-io/app', 'main', 'deadbeef')
  })

  it('skips the merge base when every file has a patch', async () => {
    setupHappyPath()

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCompareCommits).not.toHaveBeenCalled()
    expect(mockRunReviewTeam).toHaveBeenCalledWith(expect.objectContaining({ diffBaseSha: null }))
  })

  it('never diffs locally on a default-branch clone, so a patch-less file stays not reviewed', async () => {
    setupHappyPath({ verdict: 'approve', findings: [] })
    mockAcquireWorktree.mockRejectedValue(new Error('fetch failed'))
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'db/seed.sql', status: 'modified', additions: 9000, deletions: 0 },
    ])

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCompareCommits).not.toHaveBeenCalled()
    expect(mockGitDiffAt).not.toHaveBeenCalled()
    expect(teamCall().files[1].patch).toBeUndefined()
    expect(mockRunReviewTeam).toHaveBeenCalledWith(expect.objectContaining({ rootPath: '/tmp/x', diffBaseSha: null }))
    const review = postedReview()
    expect(review.event).toBe('COMMENT')
    expect(review.body).toContain('<summary>⚠️ Files not reviewed (1)</summary>\n\n- `db/seed.sql`\n')
  })

  it('still reviews without the local diff fallback when the merge base cannot be resolved', async () => {
    setupHappyPath()
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'db/seed.sql', status: 'modified', additions: 9000, deletions: 0 },
    ])
    mockCompareCommits.mockRejectedValue(new Error('Not Found'))
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

    await runReview(trigger(), { logger })

    expect(mockRunReviewTeam).toHaveBeenCalledWith(expect.objectContaining({ diffBaseSha: null }))
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('Not Found'))
    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
  })

  it('only retries body-only on a 422; other errors surface as a failure comment', async () => {
    setupHappyPath({ verdict: 'comment', findings: [finding()] })
    mockCreatePullRequestReview.mockRejectedValue(Object.assign(new Error('Server Error'), { status: 503 }))

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(mockCreateIssueComment).toHaveBeenCalledTimes(2)
    expect(mockCreateIssueComment.mock.calls[0][2]).toContain(WALKTHROUGH_MARKER)
    expect(mockCreateIssueComment.mock.calls[1][2]).toMatch(/could not complete/i)
  })

  it('anchors the review to the freshest head when a push lands during file fetch', async () => {
    setupHappyPath()
    mockGetPullRequest
      .mockResolvedValueOnce(prData({ head: { sha: 'sha-a', ref: 'fix/totals' } }))
      .mockResolvedValueOnce(prData({ head: { sha: 'sha-b', ref: 'fix/totals' } }))

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview.mock.calls[0][2].commitId).toBe('sha-b')
  })

  it('references the reviewed head sha (not the stale trigger sha) in the failure comment', async () => {
    setupHappyPath({ pr: prData({ head: { sha: 'newhead1', ref: 'fix/totals' } }) })
    mockListPullRequestFiles.mockRejectedValue(new Error('boom'))
    mockCreateIssueComment.mockResolvedValue({})

    await runReview(trigger(), { logger: silentLogger })

    const body = mockCreateIssueComment.mock.calls[0][2]
    expect(body).toContain('newhead')
    expect(body).not.toContain('deadbee')
  })

  it('loads the standards for the changed files from the reviewed checkout and hands them to the agent', async () => {
    setupHappyPath()
    const standards = {
      documents: [{ path: 'CLAUDE.md', content: 'No comments.', truncated: false, modified: false }],
      notInlined: [],
    }
    mockLoadStandards.mockResolvedValue(standards)

    await runReview(trigger(), { logger: silentLogger })

    expect(mockLoadStandards).toHaveBeenCalledTimes(1)
    expect(mockLoadStandards).toHaveBeenCalledWith(
      {
        repoFullName: 'acme-io/app',
        rootPath: '/tmp/wt-pr-7',
        files: [expect.objectContaining({ filename: 'src/checkout.js' })],
      },
      { logger: silentLogger }
    )
    expect(mockRunReviewTeam).toHaveBeenCalledWith(expect.objectContaining({ standards }))
  })

  it('treats verified-empty files as reviewed: no partial verdict, APPROVE still possible', async () => {
    setupHappyPath({ verdict: 'approve', findings: [] })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'apps/coverage/__init__.py', status: 'added', additions: 0, deletions: 0 },
    ])
    mockStat.mockResolvedValue({ isFile: () => true, size: 0 })

    await runReview(trigger(), { logger: silentLogger })

    expect(mockStat).toHaveBeenCalledWith('/tmp/wt-pr-7/apps/coverage/__init__.py')
    expect(teamCall().files[1]).toEqual(expect.objectContaining({ filename: 'apps/coverage/__init__.py', empty: true }))
    const review = postedReview()
    expect(review.event).toBe('APPROVE')
    expect(review.body).not.toMatch(/Partial review|Files not reviewed/)
    expect(review.body).toContain('- `apps/coverage/__init__.py` (empty)')
  })

  it('keeps a patch-less 0/0 file required when it cannot be verified empty (binary or stat failure)', async () => {
    setupHappyPath({ verdict: 'approve', findings: [] })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'assets/logo.png', status: 'added', additions: 0, deletions: 0 },
    ])
    mockStat.mockResolvedValue({ isFile: () => true, size: 2048 })

    await runReview(trigger(), { logger: silentLogger })

    expect(teamCall().files[1]).toEqual(expect.objectContaining({ filename: 'assets/logo.png', empty: false }))
    const review = postedReview()
    expect(review.event).toBe('COMMENT')
    expect(review.body).toMatch(/Partial review/)
    expect(review.body).toContain('<summary>⚠️ Files not reviewed (1)</summary>\n\n- `assets/logo.png`\n')
  })

  it('never stats author-controlled paths that escape the checkout', async () => {
    setupHappyPath()
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: '../../../etc/passwd', status: 'added', additions: 0, deletions: 0 },
    ])

    await runReview(trigger(), { logger: silentLogger })

    expect(mockStat).not.toHaveBeenCalled()
    expect(teamCall().files[1]).toEqual(expect.objectContaining({ filename: '../../../etc/passwd', empty: false }))
  })

  it('loads the spec from the current branch name, title and body and hands it to the agent', async () => {
    setupHappyPath({
      pr: prData({ title: 'Round refunds (sc-1)', body: 'Spec: sc-2', head: { sha: 'deadbeef', ref: 'feature/sc-3' } }),
    })
    const spec = { configured: true, stories: [{ id: 3, story: null }] }
    mockLoadSpec.mockResolvedValue(spec)

    await runReview(trigger(), { logger: silentLogger })

    expect(mockLoadSpec).toHaveBeenCalledTimes(1)
    expect(mockLoadSpec).toHaveBeenCalledWith(
      expect.objectContaining({ headRef: 'feature/sc-3', title: 'Round refunds (sc-1)', body: 'Spec: sc-2' }),
      { logger: silentLogger }
    )
    expect(mockRunReviewTeam).toHaveBeenCalledWith(expect.objectContaining({ spec }))
  })

  it('reviews the current head when commits landed after the trigger', async () => {
    setupHappyPath({ pr: prData({ head: { sha: 'newer-sha' } }) })

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview.mock.calls[0][2].commitId).toBe('newer-sha')
  })

  it('skips silently when the PR was closed while queued', async () => {
    setupHappyPath({ pr: prData({ state: 'closed' }) })

    await runReview(trigger(), { logger: silentLogger })

    expect(mockListPullRequestFiles).not.toHaveBeenCalled()
    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
    expect(mockCreateIssueComment).not.toHaveBeenCalled()
  })

  it('comments on the PR when the review cannot be completed', async () => {
    mockGetPullRequest.mockResolvedValue(prData())
    mockListPullRequestFiles.mockRejectedValue(new Error('boom'))
    mockCreateIssueComment.mockResolvedValue({ id: 3 })

    await expect(runReview(trigger(), { logger: silentLogger })).resolves.toBeUndefined()

    expect(mockCreateIssueComment).toHaveBeenCalledTimes(1)
    const [repo, prNumber, body] = mockCreateIssueComment.mock.calls[0]
    expect(repo).toBe('acme-io/app')
    expect(prNumber).toBe(7)
    expect(body).toMatch(/could not complete/i)
    expect(body).not.toContain('REVIEW_MAX_TURNS')
    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
  })

  it('names the turn limit as the cause when the review runs out of turns', async () => {
    setupHappyPath()
    mockRunReviewTeam.mockRejectedValue(
      Object.assign(new Error('The review hit the turn limit of 50 turns.'), {
        code: REVIEW_TURN_LIMIT_ERROR,
        maxTurns: 50,
      })
    )
    mockCreateIssueComment.mockResolvedValue({ id: 3 })
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

    await runReview(trigger(), { logger })

    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
    expect(mockCreateIssueComment).toHaveBeenCalledTimes(1)
    const body = mockCreateIssueComment.mock.calls[0][2]
    expect(body).toMatch(/could not complete/i)
    expect(body).toContain('hit the turn limit (50 turns)')
    expect(body).toContain('the PR may be too large for one review')
    expect(body).toContain('`REVIEW_MAX_TURNS` can be raised')
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error.mock.calls[0][0]).toBe('[review] Failed acme-io/app#7@deadbeef: hit the turn limit (50 turns)')
  })

  it('never throws even if the failure comment itself fails', async () => {
    mockGetPullRequest.mockResolvedValue(prData())
    mockListPullRequestFiles.mockRejectedValue(new Error('boom'))
    mockCreateIssueComment.mockRejectedValue(new Error('also boom'))

    await expect(runReview(trigger(), { logger: silentLogger })).resolves.toBeUndefined()
  })

  it('reviews from a worktree of the PR head and binds the agent tools to it', async () => {
    setupHappyPath()

    await runReview(trigger(), { logger: silentLogger })

    expect(mockAcquireWorktree).toHaveBeenCalledWith('acme-io/app', 7)
    expect(mockRunReviewTeam).toHaveBeenCalledWith(expect.objectContaining({ rootPath: '/tmp/wt-pr-7' }))
    expect(mockAcquire).not.toHaveBeenCalled()
  })

  it('releases the workspace in success and failure', async () => {
    setupHappyPath()
    await runReview(trigger(), { logger: silentLogger })
    expect(mockWorktreeRelease).toHaveBeenCalledTimes(1)

    vi.clearAllMocks()
    mockAcquireWorktree.mockResolvedValue({ localPath: '/tmp/wt-pr-7', release: mockWorktreeRelease })
    mockGetPullRequest.mockResolvedValue(prData())
    mockListPullRequestFiles.mockRejectedValue(new Error('boom'))
    mockCreateIssueComment.mockResolvedValue({})
    await runReview(trigger(), { logger: silentLogger })
    expect(mockWorktreeRelease).toHaveBeenCalledTimes(1)
  })

  it('falls back to the default-branch clone when the worktree cannot be created', async () => {
    setupHappyPath()
    mockAcquireWorktree.mockRejectedValue(new Error('fetch failed'))

    await runReview(trigger(), { logger: silentLogger })

    expect(mockRunReviewTeam).toHaveBeenCalledWith(expect.objectContaining({ rootPath: '/tmp/x' }))
    expect(mockRelease).toHaveBeenCalledTimes(1)
  })

  it('continues without a checkout when the pool cannot provide one', async () => {
    setupHappyPath()
    mockAcquireWorktree.mockRejectedValue(new Error('fetch failed'))
    mockAcquire.mockRejectedValue(new Error('pool full'))

    await runReview(trigger(), { logger: silentLogger })

    expect(mockRunReviewTeam).toHaveBeenCalledWith(expect.objectContaining({ rootPath: null }))
    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
  })

  it('puts the eyes reaction on the PR while reviewing and removes it when done', async () => {
    setupHappyPath()

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreateIssueReaction).toHaveBeenCalledWith('acme-io/app', 7, 'eyes')
    expect(mockDeleteIssueReaction).toHaveBeenCalledWith('acme-io/app', 7, 9001)
  })

  it('still reviews when the reaction cannot be added', async () => {
    setupHappyPath()
    mockCreateIssueReaction.mockRejectedValue(new Error('reactions API down'))

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(mockDeleteIssueReaction).not.toHaveBeenCalled()
  })

  it('never throws and still releases the workspace when removing the reaction fails', async () => {
    setupHappyPath()
    mockDeleteIssueReaction.mockRejectedValue(new Error('reaction already gone'))

    await expect(runReview(trigger(), { logger: silentLogger })).resolves.toBeUndefined()

    expect(mockWorktreeRelease).toHaveBeenCalledTimes(1)
  })

  it('redacts credentials from the walkthrough, the review body and the inline comments before posting', async () => {
    setupHappyPath()
    mockRunReviewTeam.mockResolvedValue(
      reviewed({
        walkthrough: 'Connects with postgres://app:s3cr3t@db.internal/soporti which leaks credentials.',
        findings: [
          finding({ body: 'Hardcoded token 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 must move to env.' }),
          finding({ line: null, severity: 'minor', body: 'Also in postgres://app:s3cr3t@db.internal/soporti.' }),
        ],
      })
    )

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(postedWalkthrough()).not.toContain('s3cr3t')
    expect(postedWalkthrough()).toContain('postgres://[redacted]@db.internal/soporti')
    expect(review.body).not.toContain('s3cr3t')
    expect(review.body).toContain('postgres://[redacted]@db.internal/soporti')
    expect(review.comments[0].body).not.toContain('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')
    expect(review.comments[0].body).toContain('[redacted]')
  })

  it('reports a patch-less file the reviewer never opened in the body', async () => {
    setupHappyPath()
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'db/seed.sql', status: 'modified', additions: 5000, deletions: 4000, patch: undefined },
    ])

    await runReview(trigger(), { logger: silentLogger })

    const { body } = postedReview()
    expect(body).toContain('<summary>⚠️ Files not reviewed (1)</summary>\n\n- `db/seed.sql`\n')
  })
})

describe('re-reviews', () => {
  beforeEach(() => vi.clearAllMocks())

  it('loads the PR history for the reviewed head and hands it to every agent', async () => {
    setupHappyPath({ pr: prData({ head: { sha: 'newhead1', ref: 'fix/totals' } }) })
    const history = reReviewHistory()
    mockLoadReviewHistory.mockResolvedValue(history)

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(mockLoadReviewHistory).toHaveBeenCalledTimes(1)
    expect(mockLoadReviewHistory).toHaveBeenCalledWith(
      {
        repoFullName: 'acme-io/app',
        prNumber: 7,
        headSha: 'newhead1',
        reviewerLogin: 'soporti-bot',
        files: [expect.objectContaining({ filename: 'src/checkout.js' })],
      },
      { logger: silentLogger }
    )
    expect(teamCall().changes).toBe(history.changes)
    expect(teamCall().sharedContext.text).toContain('## Changed since your last review (`abc1234`)')
  })

  it('says in the review info that it re-reviewed the changes since the previous review', async () => {
    setupHappyPath()
    mockLoadReviewHistory.mockResolvedValue(reReviewHistory())

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(postedReview().body).toContain('- **Commits:** `base000..deadbee` (re-review since `abc1234`)')
  })

  it('says in the review info that it re-reviewed the full diff after a force-push', async () => {
    setupHappyPath()
    mockLoadReviewHistory.mockResolvedValue(reReviewHistory({ status: 'diverged' }))

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(postedReview().body).toContain('- **Commits:** `base000..deadbee` (re-review of the full diff)')
  })

  it('collapses what changed since the last review', async () => {
    setupHappyPath()
    mockLoadReviewHistory.mockResolvedValue(reReviewHistory())
    mockRunReviewTeam.mockResolvedValue(reviewed({ previousFindings: '- Fixed: the empty cart crash' }))

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(postedReview().body).toContain(
      '<summary>♻️ Since the last review</summary>\n\n- Fixed: the empty cart crash\n'
    )
  })

  it('passes a re-review asked for with a mention through the guards of the base branch too', async () => {
    setupHappyPath({ pr: prData({ base: { ref: 'release', sha: 'base0001' } }) })
    mockLoadReviewHistory.mockResolvedValue(reReviewHistory())
    const guardChecks = [{ guard: 'MCP Guards', status: 'checked', review: { rows: [] } }]
    mockBuildReviewGuards.mockResolvedValueOnce({ tools: [], checks: guardChecks })
    const command = { ...trigger(), kind: 'mention_command', headSha: 'HEAD', dedupeKey: 'acme-io/app#7@HEAD' }

    await runReview(command, { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(mockBuildReviewGuards).toHaveBeenCalledTimes(1)
    expect(mockBuildReviewGuards.mock.calls[0][0].pullRequest.baseRef).toBe('release')
    expect(mockDecideAutoApprove).toHaveBeenCalledWith({ todayEvent: 'COMMENT', lowRisk: true, guardChecks })
  })

  it.each([
    ['a pass proposed a major finding', { findings: [finding()] }],
    ['a file was not reviewed', { reviewedPaths: [] }],
    ['a pass stopped at the turn limit', { passes: [pass('overview'), pass('correctness', { wrappedUp: true })] }],
  ])(
    'tells the guards the review is not low risk when %s',
    async (_, { findings = [], reviewedPaths, passes = PASSES }) => {
      setupHappyPath()
      mockRunReviewTeam.mockResolvedValue(reviewed({ verdict: 'approve', findings, passes }, reviewedPaths))
      const guardChecks = [{ guard: 'MCP Guards', status: 'checked', review: { rows: [] } }]
      mockBuildReviewGuards.mockResolvedValueOnce({ tools: [], checks: guardChecks })

      await runReview(trigger(), { logger: silentLogger })

      expect(mockDecideAutoApprove).toHaveBeenCalledTimes(1)
      expect(mockDecideAutoApprove).toHaveBeenCalledWith({ todayEvent: 'COMMENT', lowRisk: false, guardChecks })
    }
  )

  it('keeps the re-review info on the body-only fallback', async () => {
    setupHappyPath({ findings: [finding()] })
    mockLoadReviewHistory.mockResolvedValue(reReviewHistory())
    mockCreatePullRequestReview
      .mockRejectedValueOnce(Object.assign(new Error('Validation Failed'), { status: 422 }))
      .mockResolvedValueOnce({ id: 2 })

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(2)
    expect(postedReview(1).body).toContain('re-review since `abc1234`')
  })

  it('reports a first review in the review info and ends with the footer', async () => {
    setupHappyPath()

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    const { body } = postedReview()
    expect(body).toContain('- **Commits:** `base000..deadbee`\n- **Trigger:** review request')
    expect(body).not.toContain('re-review')
    expect(body.endsWith('<sub>Automated review by Soporti</sub>')).toBe(true)
  })
})

describe('fixed threads', () => {
  beforeEach(() => vi.clearAllMocks())

  const OPEN_THREADS = [
    { ref: 'T1', id: 'PRRT_one', commentId: '4224005529', body: '**🐛 Bug** | **🟠 Major**\n\n**Crashes on empty.**' },
    { ref: 'T2', id: 'PRRT_two', commentId: '4224005530', body: '**🐛 Bug** | **🟡 Minor**\n\n**Wrong label.**' },
  ]

  function setupReReview({ fixedThreads, controller = null }) {
    setupHappyPath()
    mockLoadReviewHistory.mockResolvedValue(reReviewHistory(undefined, OPEN_THREADS))
    mockRunReviewTeam.mockResolvedValue(reviewed({ fixedThreads }))
    if (controller) {
      mockCreatePullRequestReview.mockImplementation(async () => {
        controller.abort()
        return { id: 1 }
      })
    }
  }

  it('marks the own threads the overview found fixed as addressed and resolves them after posting the review', async () => {
    setupReReview({ fixedThreads: ['T2'] })

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(mockUpdateReviewComment).toHaveBeenCalledTimes(1)
    expect(mockUpdateReviewComment).toHaveBeenCalledWith(
      'acme-io/app',
      '4224005530',
      '**🐛 Bug** | **🟡 Minor**\n\n**Wrong label.**\n\n✅ Addressed in commit `deadbee`'
    )
    expect(mockResolveReviewThread).toHaveBeenCalledTimes(1)
    expect(mockResolveReviewThread).toHaveBeenCalledWith('PRRT_two')
    expect(postedReview().body).toContain('✅ Resolved 1 thread that is now fixed.')
    expect(mockCreatePullRequestReview.mock.invocationCallOrder[0]).toBeLessThan(
      mockUpdateReviewComment.mock.invocationCallOrder[0]
    )
  })

  it('ignores refs that are not open threads of the reviewer', async () => {
    setupReReview({ fixedThreads: ['T9', 'H1'] })

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(mockUpdateReviewComment).not.toHaveBeenCalled()
    expect(mockResolveReviewThread).not.toHaveBeenCalled()
    expect(postedReview().body).not.toContain('Resolved')
  })

  it('still posts the review and reports no failure when a thread cannot be resolved', async () => {
    setupReReview({ fixedThreads: ['T1', 'T2'] })
    mockResolveReviewThread.mockRejectedValueOnce(new Error('Resource not accessible by integration'))

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(mockResolveReviewThread).toHaveBeenCalledTimes(2)
    expect(mockCreateIssueComment).toHaveBeenCalledTimes(1)
    expect(postedWalkthrough()).toBeDefined()
    expect(silentLogger.error).not.toHaveBeenCalled()
    expect(silentLogger.warn).toHaveBeenCalledWith(
      '[review] Could not resolve the fixed thread T1 on acme-io/app#7 (Resource not accessible by integration)'
    )
  })

  it('saves the commit it checked on the findings of the threads it resolved, not on the ones GitHub refused', async () => {
    setupReReview({ fixedThreads: ['T1', 'T2'] })
    mockResolveReviewThread.mockRejectedValueOnce(new Error('Resource not accessible by integration'))
    mockSaveCheckedFixes.mockResolvedValue(undefined)

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot', review: REVIEW_RUN })

    expect(mockSaveCheckedFixes).toHaveBeenCalledTimes(1)
    expect(mockSaveCheckedFixes).toHaveBeenCalledWith([OPEN_THREADS[1]], { headSha: 'deadbeef' })
    expect(mockSaveCheckedFixes.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockResolveReviewThread.mock.invocationCallOrder[1]
    )
  })

  it('resolves nothing when the review cannot be posted', async () => {
    setupReReview({ fixedThreads: ['T1'] })
    mockCreatePullRequestReview.mockRejectedValue(Object.assign(new Error('Server Error'), { status: 500 }))

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(mockUpdateReviewComment).not.toHaveBeenCalled()
    expect(mockResolveReviewThread).not.toHaveBeenCalled()
  })

  it('resolves nothing when a newer request supersedes the review while it is posted', async () => {
    const controller = new AbortController()
    setupReReview({ fixedThreads: ['T1'], controller })

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot', signal: controller.signal })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(mockUpdateReviewComment).not.toHaveBeenCalled()
    expect(mockResolveReviewThread).not.toHaveBeenCalled()
  })
})

describe('CI status', () => {
  beforeEach(() => vi.clearAllMocks())

  it('loads the CI status of the reviewed head and hands it to every agent', async () => {
    setupHappyPath({ pr: prData({ head: { sha: 'newhead1', ref: 'fix/totals' } }) })
    const ciStatus = {
      checks: [{ name: 'lint', state: 'failed', result: 'failure', details: '2 problems' }],
      incomplete: false,
    }
    mockLoadCiStatus.mockResolvedValue(ciStatus)

    await runReview(trigger(), { logger: silentLogger })

    expect(mockLoadCiStatus).toHaveBeenCalledTimes(1)
    expect(mockLoadCiStatus).toHaveBeenCalledWith(
      { repoFullName: 'acme-io/app', headSha: 'newhead1' },
      { logger: silentLogger }
    )
    expect(mockRunReviewTeam).toHaveBeenCalledTimes(1)
    expect(teamCall().sharedContext.text).toContain('## CI status')
    expect(teamCall().sharedContext.text).toContain('- lint — failure\n  > 2 problems')
    expect(postedWalkthrough()).toContain('| CI | ❌ Failed | 1 failed: lint |')
  })

  it('reviews without waiting while CI is still running', async () => {
    setupHappyPath()
    const ciStatus = {
      checks: [{ name: 'test', state: 'pending', result: 'pending (in_progress)', details: '' }],
      incomplete: false,
    }
    mockLoadCiStatus.mockResolvedValue(ciStatus)

    await runReview(trigger(), { logger: silentLogger })

    expect(teamCall().sharedContext.text).toContain('- test — pending (in_progress)')
    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(mockCreatePullRequestReview.mock.calls[0][2].commitId).toBe('deadbeef')
  })

  it('still posts the review when the CI status could not be loaded', async () => {
    setupHappyPath()

    await runReview(trigger(), { logger: silentLogger })

    expect(teamCall().sharedContext.text).not.toContain('## CI status')
    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(mockCreateIssueComment).toHaveBeenCalledTimes(1)
    expect(postedWalkthrough()).toContain('| CI | ➖ Skipped | The CI status could not be loaded |')
  })
})

describe('review team', () => {
  beforeEach(() => vi.clearAllMocks())

  it('hands the team and the verifier the same shared context, built once from the reviewed PR', async () => {
    setupHappyPath({ findings: [finding()] })
    mockLoadStandards.mockResolvedValue({
      documents: [{ path: 'CLAUDE.md', content: 'No comments.', truncated: false, modified: false }],
      notInlined: [],
    })

    await runReview(trigger(), { logger: silentLogger })

    const { sharedContext } = teamCall()
    expect(sharedContext.text).toMatch(/^# Pull Request #7 — Fix totals\n/)
    expect(sharedContext.text).toContain('### CLAUDE.md\n\n```\nNo comments.\n```')
    expect(sharedContext.text).toContain('### src/checkout.js (modified, +2/-1)')
    expect(sharedContext.inlinedPaths).toEqual(['src/checkout.js'])
    expect(mockVerifyFindings.mock.calls[0][1].sharedContext).toBe(sharedContext)
  })

  it('never approves when a finder pass failed, and says which one', async () => {
    setupHappyPath()
    mockRunReviewTeam.mockResolvedValue(
      reviewed({
        verdict: 'approve',
        passes: [pass('overview'), pass('correctness'), pass('security', { status: 'failed' })],
      })
    )

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.event).toBe('COMMENT')
    expect(review.body).toContain('> ⚠️ **Partial review**: the security pass failed.')
    expect(review.body).toContain('- **Passes:** overview, correctness, security (❌ failed)')
    expect(postedWalkthrough()).toContain('**Merge risk:** ⚪ Unknown · the security pass failed')
  })

  it('never approves when a pass stopped at the turn limit, and marks it in the review info', async () => {
    setupHappyPath()
    mockRunReviewTeam.mockResolvedValue(
      reviewed({
        verdict: 'approve',
        passes: [pass('overview'), pass('correctness', { wrappedUp: true }), pass('security')],
      })
    )

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.event).toBe('COMMENT')
    expect(review.body).toContain('- **Passes:** overview, correctness (⏱️ stopped at the turn limit), security')
    expect(review.body).not.toContain('Partial review')
  })

  it('marks the review partial and withholds approval when the search for rules failed', async () => {
    setupHappyPath({ verdict: 'approve' })
    mockLoadStandards.mockResolvedValue({ documents: [], notInlined: [], failedSearches: ['REVIEW.md', 'AGENTS.md'] })

    await runReview(trigger(), { logger: silentLogger })

    const reason = 'the search for `REVIEW.md` and `AGENTS.md` failed'
    expect(postedReview().event).toBe('COMMENT')
    expect(postedReview().body).toContain(`**Partial review**: ${reason}`)
    expect(postedReview().body).toContain('**Standards:** search incomplete')
    expect(postedWalkthrough()).toContain(`**Merge risk:** ⚪ Unknown · ${reason}`)
    expect(postedWalkthrough()).toContain(`| Standards | ⚠️ Warning | ${reason} |`)
  })

  it('holds back even a guard approval when the standards check of the second file fails', async () => {
    setupHappyPath()
    const files = ['src/checkout.js', 'src/cart.js']
    mockListPullRequestFiles.mockResolvedValue(files.map(filename => ({ filename, patch: PATCH })))
    const history = reReviewHistory()
    const ciStatus = { checks: [] }
    mockLoadReviewHistory.mockResolvedValue(history)
    mockLoadCiStatus.mockResolvedValue(ciStatus)
    const passes = [
      ...PASSES,
      pass('standards', { path: files[0], note: 'All good.' }),
      pass('standards', { path: files[1], status: 'failed' }),
    ]
    mockRunReviewTeam.mockResolvedValue(reviewed({ verdict: 'approve', passes }, files))
    const guardChecks = [{ guard: 'Merge', required: true, review: { rows: [] } }]
    mockBuildReviewGuards.mockResolvedValueOnce({ tools: [], checks: guardChecks })

    await runReview(trigger(), { logger: silentLogger })

    expect(teamCall().history).toBe(history)
    expect(teamCall().ciStatus).toBe(ciStatus)
    expect(mockDecideAutoApprove).toHaveBeenCalledTimes(1)
    expect(mockDecideAutoApprove).toHaveBeenCalledWith({ todayEvent: 'COMMENT', lowRisk: false, guardChecks })
    expect(postedReview().event).toBe('COMMENT')
    expect(postedReview().body).toContain('Incomplete standards checks (1)</summary>\n\n- `src/cart.js` (failed)')
    expect(postedWalkthrough()).toContain('| Standards | ⚠️ Warning | 1 of 2 files checked |')
  })

  it('never approves without an overview and posts a minimal walkthrough instead', async () => {
    setupHappyPath()
    mockRunReviewTeam.mockResolvedValue({
      ...reviewed({ passes: [pass('overview', { status: 'failed' }), pass('correctness'), pass('security')] }),
      overview: null,
    })

    await runReview(trigger(), { logger: silentLogger })

    expect(postedReview().event).toBe('COMMENT')
    expect(postedWalkthrough()).toContain(
      '**Fix totals**\n\n> ⚠️ The overview is unavailable for this review: its pass did not complete.'
    )
  })

  it('posts the findings ordered by severity, then path, then line', async () => {
    setupHappyPath({
      findings: [
        finding({ path: 'src/checkout.js', line: 12, severity: 'minor', title: 'Minor at 12.' }),
        finding({ path: 'src/checkout.js', line: 10, severity: 'minor', title: 'Minor at 10.' }),
        finding({ path: 'src/cart.js', line: 11, severity: 'minor', title: 'Minor in cart.' }),
        finding({ path: 'src/checkout.js', line: 13, severity: 'critical', title: 'Critical.' }),
      ],
    })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'src/cart.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
    ])

    await runReview(trigger(), { logger: silentLogger })

    expect(postedReview().comments.map(comment => comment.body.match(/\*\*([^*]+\.)\*\*/)[1])).toEqual([
      'Critical.',
      'Minor in cart.',
      'Minor at 10.',
      'Minor at 12.',
    ])
  })

  it('posts the evidence of a verified finding and sums up the verification in the review info', async () => {
    setupHappyPath({ findings: [finding(), finding({ line: 12, severity: 'minor' })] })
    mockVerifyFindings.mockResolvedValue(
      verified([{ ...finding(), evidence: 'src/cart.js:8 returns undefined for an empty cart.' }], {
        proposed: 2,
        confirmed: 1,
        dropped: 1,
      })
    )

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.comments[0].body).toContain(
      '<summary>🔍 Why this was flagged</summary>\n\nsrc/cart.js:8 returns undefined for an empty cart.'
    )
    expect(review.body).toContain('- **Verification:** 2 proposed · 1 confirmed · 0 downgraded · 1 dropped')
  })

  it('takes the coverage from the files the team inlined or read', async () => {
    setupHappyPath({ verdict: 'approve', reviewedPaths: ['src/checkout.js', 'db/seed.sql'] })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'db/seed.sql', status: 'modified', additions: 9000, deletions: 0 },
    ])

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.event).toBe('APPROVE')
    expect(review.body).toContain('<summary>📒 Files reviewed (2)</summary>')
  })

  it('posts the failure comment when every finder failed', async () => {
    setupHappyPath()
    mockRunReviewTeam.mockRejectedValue(new Error('model unavailable'))

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
    expect(mockCreateIssueComment).toHaveBeenCalledTimes(1)
    expect(mockCreateIssueComment.mock.calls[0][2]).toMatch(/could not complete the review/)
  })
})

describe('finding verification', () => {
  beforeEach(() => vi.clearAllMocks())

  const MAJOR = finding()
  const MINOR = finding({ line: 12, severity: 'minor', category: 'standards', title: 'Rename total.' })

  it('verifies the proposed findings against the reviewed checkout before posting', async () => {
    setupHappyPath({ findings: [MAJOR, MINOR] })
    const controller = new AbortController()

    await runReview(trigger(), { logger: silentLogger, signal: controller.signal })

    expect(mockVerifyFindings).toHaveBeenCalledTimes(1)
    expect(mockVerifyFindings).toHaveBeenCalledWith([MAJOR, MINOR], {
      trigger: expect.objectContaining({ repoFullName: 'acme-io/app', prNumber: 7, headSha: 'deadbeef' }),
      files: [expect.objectContaining({ filename: 'src/checkout.js', generated: false })],
      sharedContext: teamCall().sharedContext,
      changes: null,
      rootPath: '/tmp/wt-pr-7',
      diffBaseSha: null,
      toolkit: teamCall().toolkit,
      signal: controller.signal,
      progress: teamCall().progress,
      logger: silentLogger,
    })
  })

  it('builds the tools once and hands the same ones to the team and the verifiers, so their prompts share the cache', async () => {
    setupHappyPath({ findings: [MAJOR] })

    await runReview(trigger(), { logger: silentLogger })

    expect(mockBuildReviewToolkit).toHaveBeenCalledTimes(1)
    expect(mockBuildReviewToolkit).toHaveBeenCalledWith({
      repoFullName: 'acme-io/app',
      rootPath: '/tmp/wt-pr-7',
      overviewTools: [{ name: 'suggest_reviewer' }],
    })
    expect(mockVerifyFindings.mock.calls[0][1].toolkit).toBe(teamCall().toolkit)
  })

  it('does not post a refuted finding', async () => {
    setupHappyPath({ findings: [MAJOR, MINOR] })
    mockVerifyFindings.mockResolvedValue(verified([MINOR], { proposed: 2, dropped: 1 }))

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.comments).toEqual([
      expect.objectContaining({ line: 12, body: expect.stringContaining('Rename total.') }),
    ])
    expect(review.body).not.toContain('sumItems throws on an empty cart.')
    expect(review.body.split('\n')[0]).toBe('**Actionable comments posted: 1** · 🟡 1 minor')
    expect(postedWalkthrough()).toContain('**Merge risk:** 🟢 Low · no blocking issues found')
  })

  it('posts a downgraded finding with its new severity in the comment, the header and the merge risk', async () => {
    setupHappyPath({ findings: [MAJOR] })
    mockVerifyFindings.mockResolvedValue(verified([{ ...MAJOR, severity: 'minor' }]))

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(
      review.comments[0].body.startsWith('**🐛 Bug** | **🟡 Minor**\n\n**sumItems throws on an empty cart.**')
    ).toBe(true)
    expect(review.body.split('\n')[0]).toBe('**Actionable comments posted: 1** · 🟡 1 minor')
    expect(postedWalkthrough()).toContain('**Merge risk:** 🟢 Low · no blocking issues found')
  })

  it('never approves once the reviewer proposed a blocking finding, even when verification refuted it', async () => {
    setupHappyPath({ verdict: 'approve', findings: [MAJOR] })
    mockVerifyFindings.mockResolvedValue(verified([]))

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.event).toBe('COMMENT')
    expect(review.comments).toEqual([])
    expect(review.body.split('\n')[0]).toBe('**Actionable comments posted: 0**')
  })

  it('never approves when verification downgraded every blocking finding, but posts the lower severities', async () => {
    setupHappyPath({ verdict: 'approve', findings: [{ ...MAJOR, severity: 'critical' }, MAJOR] })
    mockVerifyFindings.mockResolvedValue(
      verified([
        { ...MAJOR, severity: 'minor' },
        { ...MAJOR, severity: 'nit' },
      ])
    )

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.event).toBe('COMMENT')
    expect(review.comments).toEqual([expect.objectContaining({ line: 11, body: expect.stringContaining('🟡 Minor') })])
    expect(review.body.split('\n')[0]).toBe('**Actionable comments posted: 1** · 🟡 1 minor')
    expect(review.body).toContain('<summary>🧹 Nitpick comments (1)</summary>')
  })

  it('never approves once verification raised a minor finding to major, and posts it as major', async () => {
    setupHappyPath({ verdict: 'approve', findings: [MINOR] })
    mockVerifyFindings.mockResolvedValue(verified([{ ...MINOR, severity: 'major' }], { confirmed: 0, raised: 1 }))

    await runReview(trigger(), { logger: silentLogger })

    const review = postedReview()
    expect(review.event).toBe('COMMENT')
    expect(review.comments).toEqual([expect.objectContaining({ line: 12, body: expect.stringContaining('🟠 Major') })])
    expect(review.body).toContain('- **Verification:** 1 proposed · 0 confirmed · 1 raised · 0 downgraded · 0 dropped')
  })

  it('still approves an approved review whose findings were only minor or nit', async () => {
    setupHappyPath({ verdict: 'approve', findings: [MINOR] })

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview.mock.calls[0][2].event).toBe('APPROVE')
  })

  it('posts nothing when a newer request supersedes the review during verification', async () => {
    setupHappyPath({ findings: [MAJOR] })
    const controller = new AbortController()
    mockVerifyFindings.mockImplementation(async () => {
      controller.abort()
      throw new DOMException('This operation was aborted', 'AbortError')
    })

    await runReview(trigger(), { logger: silentLogger, signal: controller.signal })

    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
    expect(mockCreateIssueComment).not.toHaveBeenCalled()
    expect(mockWorktreeRelease).toHaveBeenCalledTimes(1)
  })

  it('posts nothing when the abort lands right after verification finished', async () => {
    setupHappyPath({ findings: [MAJOR] })
    const controller = new AbortController()
    mockVerifyFindings.mockImplementation(async proposed => {
      controller.abort()
      return verified(proposed)
    })

    await runReview(trigger(), { logger: silentLogger, signal: controller.signal })

    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
    expect(mockCreateIssueComment).not.toHaveBeenCalled()
  })
})

describe('superseded reviews', () => {
  beforeEach(() => vi.clearAllMocks())

  it('posts nothing when a newer request aborts the review mid-run, and still cleans up', async () => {
    setupHappyPath()
    const controller = new AbortController()
    mockRunReviewTeam.mockImplementation(async () => {
      controller.abort()
      throw new DOMException('This operation was aborted', 'AbortError')
    })

    await runReview(trigger(), { logger: silentLogger, signal: controller.signal })

    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
    expect(mockCreateIssueComment).not.toHaveBeenCalled()
    expect(mockDeleteIssueReaction).toHaveBeenCalledWith('acme-io/app', 7, 9001)
    expect(mockWorktreeRelease).toHaveBeenCalledTimes(1)
  })

  it('posts nothing when the abort lands right after the agent finished', async () => {
    setupHappyPath()
    const controller = new AbortController()
    mockRunReviewTeam.mockImplementation(async () => {
      controller.abort()
      return reviewed({ verdict: 'approve', findings: [] })
    })

    await runReview(trigger(), { logger: silentLogger, signal: controller.signal })

    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
    expect(mockCreateIssueComment).not.toHaveBeenCalled()
  })

  it('skips the agent when the review was aborted while it loaded the PR', async () => {
    setupHappyPath()
    const controller = new AbortController()
    mockLoadReviewHistory.mockImplementation(async () => {
      controller.abort()
      return null
    })

    await runReview(trigger(), { logger: silentLogger, signal: controller.signal })

    expect(mockRunReviewTeam).not.toHaveBeenCalled()
    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
    expect(mockCreateIssueComment).not.toHaveBeenCalled()
  })

  it('hands the abort signal to the agent', async () => {
    setupHappyPath()
    const controller = new AbortController()

    await runReview(trigger(), { logger: silentLogger, signal: controller.signal })

    expect(mockRunReviewTeam).toHaveBeenCalledWith(expect.objectContaining({ signal: controller.signal }))
    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
  })
})

describe('review body header', () => {
  beforeEach(() => vi.clearAllMocks())

  function body() {
    return postedReview().body
  }

  it('leads an approved review with the approval line', async () => {
    setupHappyPath({ verdict: 'approve', findings: [] })

    await runReview(trigger(), { logger: silentLogger })

    expect(body().split('\n')[0]).toBe('✅ **Approved**: trivial change, safe to merge')
  })

  it('leads a clean comment review with no actionable comments', async () => {
    setupHappyPath({ verdict: 'comment', findings: [] })

    await runReview(trigger(), { logger: silentLogger })

    expect(body().split('\n')[0]).toBe('**Actionable comments posted: 0**')
    expect(body()).not.toMatch(/Partial review|Outside diff range|Nitpick/)
  })

  it('rolls up the severities of the actionable findings', async () => {
    setupHappyPath({
      verdict: 'comment',
      findings: [
        finding({ severity: 'critical' }),
        finding({ severity: 'minor', line: 12 }),
        finding({ severity: 'minor', line: null }),
        finding({ severity: 'nit', line: 13 }),
      ],
    })

    await runReview(trigger(), { logger: silentLogger })

    expect(body().split('\n')[0]).toBe('**Actionable comments posted: 2** · 🔴 1 critical · 🟡 2 minor')
  })

  it('never hides an incomplete review, even with no findings', async () => {
    setupHappyPath({ verdict: 'comment', findings: [] })
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/checkout.js', status: 'modified', additions: 2, deletions: 1, patch: PATCH },
      { filename: 'db/seed.sql', status: 'modified', additions: 5000, deletions: 4000, patch: undefined },
    ])

    await runReview(trigger(), { logger: silentLogger })

    expect(body().split('\n\n').slice(0, 2)).toEqual([
      '**Actionable comments posted: 0**',
      '> ⚠️ **Partial review**: 1 file(s) were not reviewed (listed under Review info). A human needs to check what was not covered.',
    ])
    expect(postedWalkthrough()).toContain('**Merge risk:** ⚪ Unknown · 1 file(s) not reviewed')
  })

  it('reviews the current head and reports the mention trigger for a review command', async () => {
    setupHappyPath({ pr: prData({ head: { sha: 'cafe1234', ref: 'fix/totals' } }) })
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }
    const command = {
      ...trigger(),
      kind: 'mention_command',
      headSha: 'HEAD',
      channel: 'issue',
      commentId: 300,
      dedupeKey: 'acme-io/app#7@HEAD',
    }

    await runReview(command, { logger, reviewerLogin: 'soporti-bot' })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    const [repo, prNumber, review] = mockCreatePullRequestReview.mock.calls[0]
    expect([repo, prNumber, review.commitId]).toEqual(['acme-io/app', 7, 'cafe1234'])
    expect(review.body).toContain('- **Trigger:** mention')
    expect(logger.log).not.toHaveBeenCalledWith(expect.stringContaining('Head moved'))
  })

  it('reports the label trigger in the review info', async () => {
    setupHappyPath()

    await runReview({ ...trigger(), kind: 'labeled' }, { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(body()).toContain('- **Trigger:** label')
  })

  it('reports the push trigger in the review info of a re-review started by a push', async () => {
    setupHappyPath()

    await runReview({ ...trigger(), kind: 'synchronize' }, { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(body()).toContain('- **Trigger:** push')
  })

  it('reports the standards documents and the stories it applied', async () => {
    setupHappyPath()
    mockLoadStandards.mockResolvedValue({
      documents: [{ path: 'REVIEW.md', modified: false, content: 'Flag N+1 queries.', truncated: false }],
      notInlined: [{ path: 'docs/adr/0001-x.md', modified: false }],
    })
    mockLoadSpec.mockResolvedValue({
      configured: true,
      stories: [
        {
          id: 1234,
          story: { name: 'Round refunds', story_type: 'feature', state: 'Done', description: 'Round.', tasks: [] },
        },
        { id: 1235, story: null },
      ],
    })
    mockRunReviewTeam.mockResolvedValue(
      reviewed({ passes: [...PASSES, pass('spec', { note: 'Implements sc-1234.' })] })
    )

    await runReview(trigger(), { logger: silentLogger })

    expect(body()).toContain('- **Standards:** `REVIEW.md`, `docs/adr/0001-x.md`\n- **Spec:** sc-1234, sc-1235')
    expect(postedWalkthrough()).toContain('| Spec | ✅ Passed | Implements sc-1234. |')
  })

  it('lists the detected stories but skips the spec check when Shortcut is not configured', async () => {
    setupHappyPath()
    mockLoadSpec.mockResolvedValue({ configured: false, stories: [{ id: 1234, story: null }] })

    await runReview(trigger(), { logger: silentLogger })

    expect(body()).toContain('- **Spec:** sc-1234')
    expect(postedWalkthrough()).toContain('| Spec | ➖ Skipped | No spec available |')
  })

  it('lists the detected stories but skips the spec check when every story failed to load', async () => {
    setupHappyPath()
    mockLoadSpec.mockResolvedValue({
      configured: true,
      stories: [
        { id: 1234, story: null },
        { id: 1235, story: null },
      ],
    })

    await runReview(trigger(), { logger: silentLogger })

    expect(body()).toContain('- **Spec:** sc-1234, sc-1235')
    expect(postedWalkthrough()).toContain('| Spec | ➖ Skipped | No spec available |')
  })

  it('reports no standards and skips the spec check when nothing was found or detected', async () => {
    setupHappyPath()

    await runReview(trigger(), { logger: silentLogger })

    expect(body()).toContain('- **Standards:** none found\n- **Spec:** none')
    expect(postedWalkthrough()).toContain('| Spec | ➖ Skipped | No spec available |')
  })
})

describe('walkthrough comment', () => {
  beforeEach(() => vi.clearAllMocks())

  it('posts the walkthrough before the review', async () => {
    setupHappyPath({ findings: [finding({ severity: 'critical', title: 'Charges the wrong customer.' })] })

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreateIssueComment).toHaveBeenCalledTimes(1)
    const [repo, prNumber, walkthrough] = mockCreateIssueComment.mock.calls[0]
    expect([repo, prNumber]).toEqual(['acme-io/app', 7])
    expect(walkthrough).toMatch(/^<!-- soporti:walkthrough -->\n## 📝 Walkthrough\n\nRecomputes the checkout total/)
    expect(walkthrough).toContain('**Merge risk:** 🔴 High · Charges the wrong customer.')
    expect(walkthrough).toContain('Last reviewed commit: `deadbee`')
    expect(mockCreateIssueComment.mock.invocationCallOrder[0]).toBeLessThan(
      mockCreatePullRequestReview.mock.invocationCallOrder[0]
    )
  })

  it('gives the overview suggest_reviewer and puts its pick in the walkthrough', async () => {
    setupHappyPath()
    mockReadSuggestion.mockReturnValueOnce({ login: 'ana', knowledge: 3, load: 1 })

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    const [context] = mockBuildReviewerSuggestion.mock.calls[0]
    expect(context).toMatchObject({
      trigger: { repoFullName: 'acme-io/app', prNumber: 7, authorLogin: 'dev', baseRef: 'main' },
      pr: { user: { login: 'dev' } },
      files: [expect.objectContaining({ filename: 'src/checkout.js', generated: false })],
      reviewerLogin: 'soporti-bot',
    })
    expect(teamCall().toolkit.overviewTools).toEqual([{ name: 'suggest_reviewer' }])
    expect(postedWalkthrough()).toContain('👥 @ana could be a good reviewer')
  })

  it('suggests no reviewer when Soporti approves the pull request', async () => {
    setupHappyPath({ verdict: 'approve', findings: [] })
    mockReadSuggestion.mockReturnValueOnce({ login: 'ana', knowledge: 3, load: 1 })

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(postedWalkthrough()).not.toContain('👥')
  })

  it('edits its own walkthrough on a re-review instead of posting another one', async () => {
    setupHappyPath()
    mockListIssueComments.mockResolvedValue([
      { id: 77, user: { login: 'soporti-bot' }, body: `${WALKTHROUGH_MARKER}\n## 📝 Walkthrough\n\nOld.` },
    ])

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot' })

    expect(mockUpdateIssueComment).toHaveBeenCalledTimes(1)
    expect(mockUpdateIssueComment).toHaveBeenCalledWith(
      'acme-io/app',
      77,
      expect.stringContaining('comment `@soporti-bot review` to request a new one')
    )
    expect(mockCreateIssueComment).not.toHaveBeenCalled()
    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
  })

  it('still posts the review when the walkthrough cannot be posted', async () => {
    setupHappyPath()
    mockCreateIssueComment.mockRejectedValue(new Error('Forbidden'))
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

    await runReview(trigger(), { logger })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(logger.warn).toHaveBeenCalledWith(
      '[review] Could not post the walkthrough on acme-io/app#7 (Forbidden); posting the review anyway'
    )
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('posts no review when a newer request supersedes the run while the walkthrough is posted', async () => {
    setupHappyPath()
    const controller = new AbortController()
    mockCreateIssueComment.mockImplementation(async () => {
      controller.abort()
      return { id: 50 }
    })

    await runReview(trigger(), { logger: silentLogger, signal: controller.signal })

    expect(mockCreateIssueComment).toHaveBeenCalledTimes(1)
    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
  })
})

describe('runReview record', () => {
  function statusWrites() {
    const calls = [...mockUpdateRunningReview.mock.calls, ...mockCompleteRunningReview.mock.calls]

    return calls.map(([, fields]) => fields).filter(fields => fields.status)
  }

  function finalWrite() {
    const [final] = statusWrites()

    return final
  }

  beforeEach(() => {
    vi.clearAllMocks()
    mockUpdateRunningReview.mockResolvedValue(undefined)
    mockCompleteRunningReview.mockResolvedValue(undefined)
    mockUpdateStoredPullRequest.mockResolvedValue({ id: 5, state: 'open' })
    mockSaveReviewFindings.mockResolvedValue(undefined)
    mockListCommentsOfReview.mockResolvedValue([])
    mockListReviewThreads.mockResolvedValue({ threads: [] })
  })

  function savedFindings() {
    return mockSaveReviewFindings.mock.calls[0][1]
  }

  it('saves every finding the review proposed once it is posted and before it ends, the dropped ones too', async () => {
    const posted = finding({ passPosition: 1 })
    const refuted = finding({ line: 12, title: 'Refuted.', passPosition: 2 })
    setupHappyPath({ findings: [posted, refuted] })
    mockVerifyFindings.mockResolvedValue({
      ...verified([posted], { proposed: 2, dropped: 1 }),
      outcomes: [unchecked(posted), { proposed: refuted, finding: null, votes: [], dropReason: 'rejected' }],
    })

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    const [saveOrder] = mockSaveReviewFindings.mock.invocationCallOrder

    expect(mockSaveReviewFindings).toHaveBeenCalledTimes(1)
    expect(mockSaveReviewFindings.mock.calls[0][0]).toBe(REVIEW_RUN)
    expect(
      savedFindings().map(({ title, placement, dropReason, passPosition }) => [
        title,
        placement,
        dropReason,
        passPosition,
      ])
    ).toEqual([
      ['sumItems throws on an empty cart.', 'thread', null, 1],
      ['Refuted.', 'dropped', 'rejected', 2],
    ])
    expect(saveOrder).toBeGreaterThan(mockCreatePullRequestReview.mock.invocationCallOrder[0])
    expect(saveOrder).toBeLessThan(mockCompleteRunningReview.mock.invocationCallOrder[0])
  })

  it('saves the threads its history read under the stored PR before the team looks for findings', async () => {
    setupHappyPath()
    const reading = { readAt: new Date('2027-01-01T10:00:00Z'), threads: [{ id: 'PRRT_a', comments: [] }] }
    mockLoadReviewHistory.mockResolvedValue({ ...reReviewHistory(), reading })

    await runReview(trigger(), { logger: silentLogger, reviewerLogin: 'soporti-bot', review: REVIEW_RUN })

    expect(mockSaveFindingThreads).toHaveBeenCalledTimes(1)
    expect(mockSaveFindingThreads).toHaveBeenCalledWith(5, reading, { reviewerLogin: 'soporti-bot' })
    expect(mockSaveFindingThreads.mock.invocationCallOrder[0]).toBeLessThan(
      mockRunReviewTeam.mock.invocationCallOrder[0]
    )
  })

  it('links each finding with a thread to the comment its review posted and the thread that comment opened', async () => {
    setupHappyPath({ findings: [finding(), finding({ title: 'Wrong label.', severity: 'minor' })] })
    mockCreatePullRequestReview.mockResolvedValue({ id: 4100, html_url: REVIEW_URL })
    mockListCommentsOfReview.mockImplementation(async () => {
      return postedReview()
        .comments.map(({ path, body }, index) => ({ id: 4224005529 + index, path, body }))
        .reverse()
    })
    mockListReviewThreads.mockResolvedValue({
      threads: [
        { id: 'PRRT_label', comments: [{ databaseId: '4224005530' }] },
        { id: 'PRRT_empty', comments: [{ databaseId: '4224005529' }] },
      ],
    })

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(mockListCommentsOfReview).toHaveBeenCalledTimes(1)
    expect(mockListCommentsOfReview).toHaveBeenCalledWith('acme-io/app', 7, 4100)
    expect(mockSaveReviewFindings).toHaveBeenCalledTimes(1)
    expect(mockSaveReviewFindings.mock.calls[0][0]).toBe(REVIEW_RUN)
    expect(
      savedFindings().map(({ title, githubCommentId, githubThreadId }) => [title, githubCommentId, githubThreadId])
    ).toEqual([
      ['sumItems throws on an empty cart.', '4224005529', 'PRRT_empty'],
      ['Wrong label.', '4224005530', 'PRRT_label'],
    ])
  })

  it('still saves the findings with a thread, without ids, when GitHub cannot list what the review posted', async () => {
    setupHappyPath({ findings: [finding()] })
    mockListCommentsOfReview.mockRejectedValue(GITHUB_ERROR)

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(mockSaveReviewFindings).toHaveBeenCalledTimes(1)
    expect(mockSaveReviewFindings.mock.calls[0][0]).toBe(REVIEW_RUN)
    expect(savedFindings()).toEqual([
      expect.objectContaining({ placement: 'thread', githubCommentId: null, githubThreadId: null }),
    ])
    expect(finalWrite()).toMatchObject({ status: 'done' })
  })

  it('saves the comments GitHub rejected as posted in the review text, without asking GitHub for their threads', async () => {
    setupHappyPath({ findings: [finding()] })
    mockCreatePullRequestReview
      .mockRejectedValueOnce(Object.assign(new Error('Unprocessable'), { status: 422 }))
      .mockResolvedValueOnce({ id: 2, html_url: REVIEW_URL })

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(mockSaveReviewFindings).toHaveBeenCalledTimes(1)
    expect(mockSaveReviewFindings.mock.calls[0][0]).toBe(REVIEW_RUN)
    expect(savedFindings().map(({ placement }) => placement)).toEqual(['inline_in_body'])
    expect(mockListCommentsOfReview).not.toHaveBeenCalled()
    expect(mockListReviewThreads).not.toHaveBeenCalled()
  })

  it('still ends the review as done when its findings cannot be saved', async () => {
    setupHappyPath({ findings: [finding()] })
    mockSaveReviewFindings.mockRejectedValue(new Error('db down'))
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

    await runReview(trigger(), { logger, review: REVIEW_RUN })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(mockCreatePullRequestReview).toHaveBeenCalledWith(
      'acme-io/app',
      7,
      expect.objectContaining({
        commitId: 'deadbeef',
        comments: [expect.objectContaining({ path: 'src/checkout.js', line: 11 })],
      })
    )
    expect(finalWrite()).toMatchObject({ status: 'done' })
    expect(logger.error).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the findings of review ${REVIEW_RUN.id}:`,
      expect.objectContaining({ message: 'db down' })
    )
  })

  it('stores what GitHub says about the PR as soon as it loads it', async () => {
    setupHappyPath()

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(mockUpdateStoredPullRequest).toHaveBeenCalledTimes(1)
    expect(mockUpdateStoredPullRequest).toHaveBeenCalledWith('acme-io/app', prData())
  })

  it('stores a PR merged before its review started as merged', async () => {
    const merged = prData({ state: 'closed', merged_at: '2026-12-31T09:30:00Z' })
    setupHappyPath({ pr: merged })

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(mockUpdateStoredPullRequest).toHaveBeenCalledTimes(1)
    expect(mockUpdateStoredPullRequest).toHaveBeenCalledWith('acme-io/app', merged)
    expect(statusWrites()).toEqual([expect.objectContaining({ status: 'cancelled', reason: 'pr_closed' })])
  })

  it('records the review as done once posted, with the link to it on GitHub and what it used', async () => {
    setupHappyPath()
    mockLoadStandards.mockResolvedValue({
      documents: [{ path: 'AGENTS.md', content: 'Use tokens.' }],
      notInlined: [{ path: 'docs/css.md', size: 90_000 }],
    })
    mockCreatePullRequestReview.mockResolvedValue({ id: 1, html_url: REVIEW_URL })
    mockLoadSpec.mockResolvedValue({
      configured: true,
      stories: [
        {
          id: 4120,
          story: { name: 'Cart scroll', story_type: 'feature', state: 'Started', description: '', tasks: [] },
        },
        { id: 4121, story: null },
      ],
    })
    mockLoadCiStatus.mockResolvedValue({
      checks: [
        { name: 'lint', state: 'pending', result: 'queued', details: '' },
        { name: 'test', state: 'completed', result: 'success', details: '' },
      ],
      incomplete: false,
    })

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(statusWrites()).toHaveLength(1)
    expect(mockCompleteRunningReview).toHaveBeenCalledTimes(1)
    expect(mockCompleteRunningReview).toHaveBeenCalledWith(REVIEW_RUN, finalWrite())
    expect(finalWrite()).toMatchObject({
      status: 'done',
      step: 'posting',
      headSha: 'deadbeef',
      isPrHead: true,
      summary: 'Recomputes the checkout total from the cart items.',
      risk: 'low',
      effort: 2,
      ciState: 'pending',
      standards: ['AGENTS.md', 'docs/css.md'],
      stories: [4120],
      approved: false,
      reviewUrl: REVIEW_URL,
      finishedAt: expect.any(Date),
    })
    expect(finalWrite().steps.map(entry => entry.name)).toEqual(['code', 'reading', 'finding', 'checking', 'posting'])
    expect(finalWrite().steps.every(entry => Number.isInteger(entry.durationMs))).toBe(true)
  })

  it.each([
    [9, 5],
    [0, 1],
  ])('stores an effort of %i as %i, the level the walkthrough shows', async (effort, stored) => {
    setupHappyPath()
    mockRunReviewTeam.mockResolvedValue(reviewed({ effort }))

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(statusWrites()).toHaveLength(1)
    expect(finalWrite()).toMatchObject({ status: 'done', effort: stored })
  })

  it('takes the link from the body-only review when GitHub rejects the inline comments', async () => {
    setupHappyPath({ findings: [finding()] })
    mockCreatePullRequestReview
      .mockRejectedValueOnce(Object.assign(new Error('Unprocessable'), { status: 422 }))
      .mockResolvedValueOnce({ id: 2, html_url: REVIEW_URL })

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(2)
    expect(finalWrite()).toMatchObject({ status: 'done', reviewUrl: REVIEW_URL, risk: 'medium' })
  })

  it('records an approval and that it read the default branch when the PR could not be downloaded', async () => {
    setupHappyPath({ verdict: 'approve' })
    mockAcquireWorktree.mockRejectedValue(new Error('fetch failed'))

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(finalWrite()).toMatchObject({ status: 'done', approved: true, isPrHead: false })
  })

  it('records that it worked with the diff alone when neither the PR nor the default branch could be downloaded', async () => {
    setupHappyPath()
    mockAcquireWorktree.mockRejectedValue(new Error('fetch failed'))
    mockAcquire.mockRejectedValue(new Error('clone failed'))

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(finalWrite()).toMatchObject({ status: 'done', isPrHead: null })
  })

  it.each([
    ['no file', ['src/checkout.js'], []],
    ['the files no pass reviewed', [], ['src/checkout.js']],
  ])('records %s as not reviewed', async (_label, reviewedPaths, notReviewed) => {
    setupHappyPath({ reviewedPaths })

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(finalWrite()).toMatchObject({ status: 'done', notReviewed })
  })

  it('records the files no pass reviewed even when checking the findings fails', async () => {
    setupHappyPath({ reviewedPaths: [] })
    mockVerifyFindings.mockRejectedValue(new Error('model unavailable'))

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(finalWrite()).toMatchObject({ status: 'failed', notReviewed: ['src/checkout.js'] })
  })

  it('records the passes, checks, model and tokens the team and the verifiers report', async () => {
    setupHappyPath({ findings: [finding()] })
    mockRunReviewTeam.mockImplementation(async ({ progress }) => {
      progress.planPasses([{ lens: 'security', part: null, parts: null, paths: null }])
      progress.startPass(0)({ status: 'completed', proposed: 1 })
      progress.addUsage({
        modelId: REVIEW_MODEL_ID,
        usage: { requests: 2, inputTokens: 900, outputTokens: 40, cachedInputTokens: 700, cacheWriteTokens: 0 },
      })

      return reviewed({ findings: [finding()] })
    })
    mockVerifyFindings.mockImplementation(async (proposed, { progress }) => {
      progress.planChecks(3)
      progress.checkDone()

      return verified(proposed)
    })

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(finalWrite()).toMatchObject({
      passes: [{ lens: 'security', status: 'completed', proposed: 1 }],
      checksTotal: 3,
      checksDone: 1,
      model: REVIEW_MODEL_ID,
      inputTokens: 900,
      cachedInputTokens: 700,
      outputTokens: 40,
    })
  })

  it.each([
    [
      'the model did not answer while it looked for problems',
      () => mockRunReviewTeam.mockRejectedValue(new Error('overloaded')),
      { step: 'finding', reason: 'model_unavailable' },
    ],
    [
      'it ran out of turns',
      () => mockRunReviewTeam.mockRejectedValue(TURN_LIMIT_ERROR),
      { step: 'finding', reason: 'turn_limit' },
    ],
    [
      'GitHub did not answer while it read the PR',
      () => mockListPullRequestFiles.mockRejectedValue(GITHUB_ERROR),
      { step: 'reading', reason: 'github_unavailable' },
    ],
    [
      'something else broke while it read the PR',
      () => mockListPullRequestFiles.mockRejectedValue(new Error('boom')),
      { step: 'reading', reason: 'other' },
    ],
  ])('records the step and the cause of a failure when %s', async (_label, breakIt, expected) => {
    setupHappyPath()
    breakIt()

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(statusWrites()).toEqual([expect.objectContaining({ status: 'failed', ...expected })])
    expect(mockCreateIssueComment).toHaveBeenCalledWith('acme-io/app', 7, expect.stringMatching(COULD_NOT_COMPLETE_RE))
  })

  it('records the review as cancelled when the PR is no longer open at its turn', async () => {
    setupHappyPath({ pr: prData({ state: 'closed' }) })

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(statusWrites()).toEqual([
      expect.objectContaining({ status: 'cancelled', reason: 'pr_closed', finishedAt: expect.any(Date) }),
    ])
  })

  it('leaves an aborted review as it is, for the request that replaced it or the task that resumes it to decide', async () => {
    setupHappyPath()
    const controller = new AbortController()
    mockRunReviewTeam.mockImplementation(async () => {
      controller.abort()
      throw new DOMException('This operation was aborted', 'AbortError')
    })

    await runReview(trigger(), { logger: silentLogger, signal: controller.signal, review: REVIEW_RUN })
    await new Promise(resolve => setTimeout(resolve, ABORT_SETTLE_MS))

    expect(statusWrites()).toHaveLength(0)
  })

  it('records nothing for a job queued before reviews were recorded', async () => {
    setupHappyPath()

    await runReview(trigger(), { logger: silentLogger })

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(mockUpdateRunningReview).not.toHaveBeenCalled()
    expect(mockCompleteRunningReview).not.toHaveBeenCalled()
    expect(mockUpdateStoredPullRequest).not.toHaveBeenCalled()
  })

  it('posts nothing, fails nothing and takes the eyes off when the review was cancelled just before posting', async () => {
    setupHappyPath()
    mockUpdateRunningReview.mockResolvedValue(false)
    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

    await runReview(trigger(), { logger, review: REVIEW_RUN })

    expect(mockListIssueComments).not.toHaveBeenCalled()
    expect(mockCreateIssueComment).not.toHaveBeenCalled()
    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
    expect(mockCompleteRunningReview).not.toHaveBeenCalled()
    expect(statusWrites()).toEqual([])
    expect(mockDeleteIssueReaction).toHaveBeenCalledTimes(1)
    expect(mockDeleteIssueReaction).toHaveBeenCalledWith('acme-io/app', 7, 9001)
    expect(logger.log).toHaveBeenCalledWith(
      '[review] Stopped acme-io/app#7@deadbeef: it was cancelled or a newer request replaced it; posting nothing'
    )
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('posts no failure comment when the review was cancelled before it failed', async () => {
    setupHappyPath()
    mockUpdateRunningReview.mockResolvedValue(false)
    mockRunReviewTeam.mockRejectedValue(new Error('model overloaded'))

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    expect(mockCreateIssueComment).not.toHaveBeenCalled()
    expect(mockCreatePullRequestReview).not.toHaveBeenCalled()
    expect(mockDeleteIssueReaction).toHaveBeenCalledWith('acme-io/app', 7, 9001)
  })

  it('saves the posting step before anything reaches GitHub, then ends as done', async () => {
    setupHappyPath()
    mockUpdateRunningReview.mockResolvedValue(true)

    await runReview(trigger(), { logger: silentLogger, review: REVIEW_RUN })

    const postingWrites = mockUpdateRunningReview.mock.calls
      .map(([, fields], index) => ({ fields, order: mockUpdateRunningReview.mock.invocationCallOrder[index] }))
      .filter(({ fields }) => fields.step === 'posting')

    expect(postingWrites.length).toBeGreaterThan(0)
    expect(postingWrites.at(-1).order).toBeLessThan(mockCreateIssueComment.mock.invocationCallOrder[0])
    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(finalWrite()).toMatchObject({ status: 'done' })
  })

  it('still posts the review and logs when neither its PR, its progress nor its end can be saved', async () => {
    setupHappyPath()
    mockUpdateRunningReview.mockRejectedValue(new Error('db down'))
    mockCompleteRunningReview.mockRejectedValue(new Error('db down'))
    mockUpdateStoredPullRequest.mockRejectedValue(new Error('db down'))
    mockRunReviewTeam.mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, PROGRESS_WRITE_SETTLE_MS))

      return reviewed()
    })

    const logger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

    await expect(runReview(trigger(), { logger, review: REVIEW_RUN })).resolves.toBeUndefined()

    expect(mockCreatePullRequestReview).toHaveBeenCalledTimes(1)
    expect(logger.error).toHaveBeenCalledTimes(5)
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the pull request of review ${REVIEW_RUN.id}:`,
      expect.any(Error)
    )
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the posting step of review ${REVIEW_RUN.id}:`,
      expect.any(Error)
    )
    expect(logger.error).toHaveBeenCalledWith(
      `[review] Failed to save the progress of review ${REVIEW_RUN.id}:`,
      expect.any(Error)
    )
    expect(logger.error).toHaveBeenLastCalledWith(
      `[review] Failed to save the end of review ${REVIEW_RUN.id}:`,
      expect.any(Error)
    )
  })
})

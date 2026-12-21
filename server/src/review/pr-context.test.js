import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockGetPullRequest = vi.fn()
const mockListPullRequestFiles = vi.fn()
const mockCompareCommits = vi.fn()
vi.mock('../github/client.js', () => ({
  getPullRequest: mockGetPullRequest,
  listPullRequestFiles: mockListPullRequestFiles,
  compareCommits: mockCompareCommits,
}))

const mockGitDiffAt = vi.fn()
vi.mock('../repo-pool/index.js', () => ({ gitDiffAt: mockGitDiffAt }))

const mockLoadReviewHistory = vi.fn()
vi.mock('./history.js', () => ({ loadReviewHistory: mockLoadReviewHistory }))

const mockLoadCiStatus = vi.fn()
vi.mock('./ci-status.js', () => ({ loadCiStatus: mockLoadCiStatus }))

const mockLoadStandards = vi.fn()
vi.mock('./standards.js', () => ({ loadStandards: mockLoadStandards }))

const mockLoadSpec = vi.fn()
vi.mock('./spec.js', () => ({ loadSpec: mockLoadSpec }))

const mockReadFile = vi.fn()
const mockStat = vi.fn()
vi.mock('node:fs/promises', () => ({ readFile: mockReadFile, stat: mockStat }))

const { loadPullRequestContext } = await import('./pr-context.js')

const PATCH = ['@@ -1,2 +1,2 @@', ' const total = sum(items)', '-return total', '+return roundUp(total)'].join('\n')

const silentLogger = { log: vi.fn(), warn: vi.fn(), error: vi.fn() }

function trigger() {
  return {
    kind: 'mention',
    repoFullName: 'acme-io/app',
    prNumber: 7,
    dedupeKey: 'acme-io/app#7@mention-100',
    headSha: 'cafe1234',
    headRef: 'fix/sc-1234',
    baseRef: 'main',
    baseSha: 'base0001',
    title: 'Round refunds up',
    body: 'Implements sc-1234.',
    authorLogin: 'dev',
    draft: false,
    changedLines: 2,
  }
}

function setupLoaders() {
  mockListPullRequestFiles.mockResolvedValue([
    { filename: 'src/refunds.js', status: 'modified', additions: 1, deletions: 1, patch: PATCH },
  ])
  mockGetPullRequest.mockResolvedValue({ head: { sha: 'cafe1234' } })
  mockReadFile.mockRejectedValue(new Error('ENOENT'))
  mockLoadReviewHistory.mockResolvedValue(null)
  mockLoadCiStatus.mockResolvedValue({
    checks: [{ name: 'test', state: 'failed', result: 'failure', details: '' }],
    incomplete: false,
  })
  mockLoadStandards.mockResolvedValue({
    documents: [{ path: 'REVIEW.md', content: 'Money is always rounded with roundUp().' }],
    notInlined: [],
  })
  mockLoadSpec.mockResolvedValue({
    configured: true,
    stories: [
      {
        id: 1234,
        story: {
          name: 'Round refunds up',
          story_type: 'feature',
          state: 'In Development',
          description: 'Refunds round up to the cent.',
          tasks: [],
        },
      },
    ],
  })
}

describe('loadPullRequestContext', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setupLoaders()
  })

  it('loads the files, standards, spec, history and CI of the PR into one shared context', async () => {
    const workspace = { localPath: '/tmp/wt', isPrHead: true }

    const context = await loadPullRequestContext(trigger(), {
      workspace,
      reviewerLogin: 'soporti-bot',
      logger: silentLogger,
    })

    expect(context.trigger.headSha).toBe('cafe1234')
    expect(context.rootPath).toBe('/tmp/wt')
    expect(context.diffBaseSha).toBeNull()
    expect(context.changedFiles.map(file => file.filename)).toEqual(['src/refunds.js'])
    expect(context.sharedContext.inlinedPaths).toEqual(['src/refunds.js'])
    expect(context.sharedContext.text).toContain('# Pull Request #7 — Round refunds up')
    expect(context.sharedContext.text).toContain('Money is always rounded with roundUp().')
    expect(context.sharedContext.text).toContain('### sc-1234 — Round refunds up')
    expect(context.sharedContext.text).toContain('- test — failure')
    expect(context.sharedContext.text).toContain('+return roundUp(total)')
    expect(mockLoadReviewHistory).toHaveBeenCalledTimes(1)
    expect(mockLoadReviewHistory).toHaveBeenCalledWith(
      {
        repoFullName: 'acme-io/app',
        prNumber: 7,
        headSha: 'cafe1234',
        reviewerLogin: 'soporti-bot',
        files: [expect.objectContaining({ filename: 'src/refunds.js' })],
      },
      { logger: silentLogger }
    )
    expect(mockLoadStandards).toHaveBeenCalledTimes(1)
    expect(mockLoadStandards).toHaveBeenCalledWith(
      {
        repoFullName: 'acme-io/app',
        rootPath: '/tmp/wt',
        files: [expect.objectContaining({ filename: 'src/refunds.js' })],
      },
      { logger: silentLogger }
    )
    expect(mockLoadSpec).toHaveBeenCalledTimes(1)
    expect(mockLoadSpec).toHaveBeenCalledWith(expect.objectContaining({ headRef: 'fix/sc-1234' }), {
      logger: silentLogger,
    })
  })

  it('reads the context at the head the PR moved to while its files were fetched', async () => {
    mockGetPullRequest.mockResolvedValue({ head: { sha: 'beef5678' } })

    const context = await loadPullRequestContext(trigger(), { workspace: null, logger: silentLogger })

    expect(context.trigger.headSha).toBe('beef5678')
    expect(context.latestPr).toEqual({ head: { sha: 'beef5678' } })
    expect(context.sharedContext.text).toContain('Base: main ← head beef5678')
    expect(mockLoadCiStatus).toHaveBeenCalledTimes(1)
    expect(mockLoadCiStatus).toHaveBeenCalledWith(
      { repoFullName: 'acme-io/app', headSha: 'beef5678' },
      { logger: silentLogger }
    )
    expect(silentLogger.log).toHaveBeenCalledWith(
      '[review] Head moved to beef567 during file fetch on acme-io/app#7@mention-100'
    )
  })

  it('diffs locally, from the merge base, the files GitHub sent no patch for', async () => {
    mockListPullRequestFiles.mockResolvedValue([
      { filename: 'src/big.js', status: 'modified', additions: 3000, deletions: 0 },
    ])
    mockCompareCommits.mockResolvedValue({ mergeBaseSha: 'merge0001' })
    mockGitDiffAt.mockResolvedValue('@@ -0,0 +1,1 @@\n+export const big = true')

    const context = await loadPullRequestContext(trigger(), {
      workspace: { localPath: '/tmp/wt', isPrHead: true },
      logger: silentLogger,
    })

    expect(mockCompareCommits).toHaveBeenCalledTimes(1)
    expect(mockCompareCommits).toHaveBeenCalledWith('acme-io/app', 'base0001', 'cafe1234')
    expect(mockGitDiffAt).toHaveBeenCalledTimes(1)
    expect(mockGitDiffAt).toHaveBeenCalledWith('/tmp/wt', 'src/big.js', { baseSha: 'merge0001' })
    expect(context.diffBaseSha).toBe('merge0001')
    expect(context.files[0].patch).toBeUndefined()
    expect(context.changedFiles[0].patch).toBe('@@ -0,0 +1,1 @@\n+export const big = true')
    expect(context.sharedContext.text).toContain('+export const big = true')
  })
})

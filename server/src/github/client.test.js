import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockListForAuthenticatedUser = vi.fn()
const mockGetAuthenticated = vi.fn()
const mockPullsGet = vi.fn()
const mockPullsList = vi.fn()
const mockPullsCreate = vi.fn()
const mockListFiles = vi.fn()
const mockListCommits = vi.fn()
const mockGetCommit = vi.fn()
const mockCreateReview = vi.fn()
const mockCreateComment = vi.fn()
const mockUpdateComment = vi.fn()
const mockListComments = vi.fn()
const mockListReviewComments = vi.fn()
const mockListCommentsForReview = vi.fn()
const mockUpdateReviewComment = vi.fn()
const mockCreateReplyForReviewComment = vi.fn()
const mockCreateForIssue = vi.fn()
const mockDeleteForIssue = vi.fn()
const mockCreateForIssueComment = vi.fn()
const mockCreateForPullRequestReviewComment = vi.fn()
const mockListReviews = vi.fn()
const mockGraphql = vi.fn()
const mockCompareCommitsWithBasehead = vi.fn()
const mockListForRef = vi.fn()
const mockGetCombinedStatusForRef = vi.fn()
const mockReposGet = vi.fn()
const mockGetCollaboratorPermissionLevel = vi.fn()
const mockGetContent = vi.fn()
const mockRateLimitGet = vi.fn()

const NO_SIGNAL = { signal: undefined }

vi.mock('@octokit/rest', () => ({
  Octokit: class {
    constructor() {
      this.repos = {
        listForAuthenticatedUser: mockListForAuthenticatedUser,
        compareCommitsWithBasehead: mockCompareCommitsWithBasehead,
        getCombinedStatusForRef: mockGetCombinedStatusForRef,
        get: mockReposGet,
        getCommit: mockGetCommit,
        getCollaboratorPermissionLevel: mockGetCollaboratorPermissionLevel,
        getContent: mockGetContent,
        listCommits: mockListCommits,
      }
      this.checks = { listForRef: mockListForRef }
      this.rateLimit = { get: mockRateLimitGet }
      this.graphql = mockGraphql
      this.users = { getAuthenticated: mockGetAuthenticated }
      this.pulls = {
        get: mockPullsGet,
        list: mockPullsList,
        create: mockPullsCreate,
        listFiles: mockListFiles,
        createReview: mockCreateReview,
        listReviewComments: mockListReviewComments,
        listCommentsForReview: mockListCommentsForReview,
        updateReviewComment: mockUpdateReviewComment,
        listReviews: mockListReviews,
        createReplyForReviewComment: mockCreateReplyForReviewComment,
      }
      this.issues = {
        createComment: mockCreateComment,
        updateComment: mockUpdateComment,
        listComments: mockListComments,
      }
      this.reactions = {
        createForIssue: mockCreateForIssue,
        deleteForIssue: mockDeleteForIssue,
        createForIssueComment: mockCreateForIssueComment,
        createForPullRequestReviewComment: mockCreateForPullRequestReviewComment,
      }
    }
  },
}))

const getGithubToken = vi.fn(async () => 'test-token')
vi.mock('./settings.js', () => ({ getGithubToken }))

const {
  listRepos,
  getAuthenticatedLogin,
  getAuthenticatedUser,
  getPullRequest,
  createPullRequest,
  listPullRequestFiles,
  listMergedPullRequests,
  getPullRequestDetails,
  listCommits,
  getCommit,
  createPullRequestReview,
  createIssueComment,
  updateIssueComment,
  listIssueComments,
  listReviewComments,
  listCommentsOfReview,
  listPullRequestReviews,
  listReviewThreads,
  updateReviewComment,
  resolveReviewThread,
  compareCommits,
  listCheckRuns,
  listCommitStatuses,
  createReviewCommentReply,
  createIssueReaction,
  deleteIssueReaction,
  createIssueCommentReaction,
  createReviewCommentReaction,
  listPathReviewers,
  countReviewsSince,
  searchReviewedPullRequests,
  getRateLimits,
  canPushToRepository,
  listCollaborators,
  getFileText,
} = await import('./client.js')

describe('listRepos', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns formatted repo list', async () => {
    mockListForAuthenticatedUser.mockResolvedValue({
      data: [
        { full_name: 'org/app', description: 'Main app', language: 'JavaScript', default_branch: 'main' },
        { full_name: 'org/lib', description: null, language: 'TypeScript', default_branch: 'master' },
      ],
    })

    const repos = await listRepos()
    expect(repos).toEqual([
      { fullName: 'org/app', description: 'Main app', language: 'JavaScript', defaultBranch: 'main' },
      { fullName: 'org/lib', description: '', language: 'TypeScript', defaultBranch: 'master' },
    ])
  })

  it('paginates through multiple pages', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({
      full_name: `org/repo-${i}`,
      description: '',
      language: 'JS',
      default_branch: 'main',
    }))
    const page2 = Array.from({ length: 50 }, (_, i) => ({
      full_name: `org/repo-${100 + i}`,
      description: '',
      language: 'JS',
      default_branch: 'main',
    }))

    mockListForAuthenticatedUser.mockResolvedValueOnce({ data: page1 }).mockResolvedValueOnce({ data: page2 })

    const repos = await listRepos()
    expect(repos.length).toBe(150)
    expect(mockListForAuthenticatedUser).toHaveBeenCalledTimes(2)
  })

  it('hands the signal to every page it asks for, so a caller can stop the listing', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({ full_name: `org/repo-${i}` }))
    const { signal } = new AbortController()

    mockListForAuthenticatedUser.mockResolvedValueOnce({ data: page1 }).mockResolvedValueOnce({ data: [] })

    await listRepos({ signal })

    expect(mockListForAuthenticatedUser).toHaveBeenCalledTimes(2)
    expect(mockListForAuthenticatedUser).toHaveBeenNthCalledWith(1, {
      per_page: 100,
      page: 1,
      sort: 'updated',
      request: { signal },
    })
    expect(mockListForAuthenticatedUser).toHaveBeenNthCalledWith(2, {
      per_page: 100,
      page: 2,
      sort: 'updated',
      request: { signal },
    })
  })

  it('handles empty repo list', async () => {
    mockListForAuthenticatedUser.mockResolvedValue({ data: [] })
    const repos = await listRepos()
    expect(repos).toEqual([])
  })
})

describe('getAuthenticatedLogin', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the login of the token owner', async () => {
    mockGetAuthenticated.mockResolvedValue({ data: { login: 'soporti-bot' } })
    expect(await getAuthenticatedLogin()).toBe('soporti-bot')
  })
})

describe('getAuthenticatedUser', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the login, id and name of the token owner', async () => {
    mockGetAuthenticated.mockResolvedValue({ data: { login: 'soporti-bot', id: 42, name: 'Soporti Bot', email: 'x' } })

    expect(await getAuthenticatedUser()).toEqual({ login: 'soporti-bot', id: 42, name: 'Soporti Bot' })
  })

  it('returns a null name when the account has none', async () => {
    mockGetAuthenticated.mockResolvedValue({ data: { login: 'soporti-bot', id: 42 } })

    expect(await getAuthenticatedUser()).toEqual({ login: 'soporti-bot', id: 42, name: null })
  })
})

describe('createPullRequest', () => {
  beforeEach(() => vi.clearAllMocks())

  it('always opens the pull request as a draft and returns its link', async () => {
    mockPullsCreate.mockResolvedValue({
      data: { number: 12, html_url: 'https://github.com/acme-io/app/pull/12', title: 'Fix typo', draft: true, id: 9 },
    })

    const pr = await createPullRequest('acme-io/app', {
      title: 'Fix typo',
      body: 'Body',
      head: 'soporti/fix-typo-abc123',
      base: 'main',
    })

    expect(mockPullsCreate).toHaveBeenCalledTimes(1)
    expect(mockPullsCreate).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      title: 'Fix typo',
      body: 'Body',
      head: 'soporti/fix-typo-abc123',
      base: 'main',
      draft: true,
    })
    expect(pr).toEqual({ number: 12, url: 'https://github.com/acme-io/app/pull/12', title: 'Fix typo', draft: true })
  })
})

describe('getPullRequest', () => {
  beforeEach(() => vi.clearAllMocks())

  it('fetches the PR by owner/repo/number', async () => {
    mockPullsGet.mockResolvedValue({ data: { number: 7, state: 'open', head: { sha: 'abc' } } })

    const pr = await getPullRequest('acme-io/app', 7)

    expect(mockPullsGet).toHaveBeenCalledTimes(1)
    expect(mockPullsGet).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      pull_number: 7,
      request: NO_SIGNAL,
    })
    expect(pr).toEqual({ number: 7, state: 'open', head: { sha: 'abc' } })
  })

  it('hands the signal to the request, so a caller can stop it', async () => {
    const { signal } = new AbortController()

    mockPullsGet.mockResolvedValue({ data: { number: 7 } })

    await getPullRequest('acme-io/app', 7, { signal })

    expect(mockPullsGet).toHaveBeenCalledTimes(1)
    expect(mockPullsGet).toHaveBeenCalledWith({ owner: 'acme-io', repo: 'app', pull_number: 7, request: { signal } })
  })
})

describe('listPullRequestFiles', () => {
  beforeEach(() => vi.clearAllMocks())

  it('fetches the PR files with owner/repo/number', async () => {
    mockListFiles.mockResolvedValue({
      data: [{ filename: 'a.js', status: 'modified', patch: '@@', additions: 1, deletions: 0 }],
    })

    const files = await listPullRequestFiles('acme-io/app', 7)

    expect(mockListFiles).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'acme-io', repo: 'app', pull_number: 7, per_page: 100, page: 1 })
    )
    expect(files).toEqual([{ filename: 'a.js', status: 'modified', patch: '@@', additions: 1, deletions: 0 }])
  })

  it('paginates through multiple pages', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({ filename: `f${i}.js` }))
    const page2 = [{ filename: 'last.js' }]
    mockListFiles.mockResolvedValueOnce({ data: page1 }).mockResolvedValueOnce({ data: page2 })

    const files = await listPullRequestFiles('acme-io/app', 7)

    expect(files.length).toBe(101)
    expect(mockListFiles).toHaveBeenCalledTimes(2)
  })
})

describe('listMergedPullRequests', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists the PRs merged in the window and maps their fields', async () => {
    mockPullsList.mockResolvedValue({
      data: [
        {
          number: 7,
          title: 'Add MCP tokens',
          body: 'Adds tokens.',
          user: { login: 'ana' },
          state: 'closed',
          merged_at: '2026-12-11T10:00:00Z',
          html_url: 'https://github.com/acme-io/app/pull/7',
          base: { ref: 'main' },
          head: { ref: 'mcp-tokens' },
          merge_commit_sha: 'abc123',
        },
        { number: 8, merged_at: '2026-12-10T10:00:00Z', updated_at: '2026-12-11T10:00:00Z' },
        { number: 9, merged_at: null, updated_at: '2026-12-11T11:00:00Z' },
        { number: 10, merged_at: '2026-12-12T09:00:00Z', updated_at: '2026-12-12T09:00:00Z' },
      ],
    })

    const result = await listMergedPullRequests('acme-io/app', {
      since: '2026-12-11T08:13:00Z',
      until: '2026-12-12T08:13:00Z',
    })

    expect(mockPullsList).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      state: 'closed',
      sort: 'updated',
      direction: 'desc',
      per_page: 100,
      page: 1,
    })
    expect(result).toEqual({
      pullRequests: [
        {
          number: 7,
          title: 'Add MCP tokens',
          body: 'Adds tokens.',
          author: 'ana',
          state: 'closed',
          mergedAt: '2026-12-11T10:00:00Z',
          url: 'https://github.com/acme-io/app/pull/7',
          baseRef: 'main',
          headRef: 'mcp-tokens',
          mergeCommitSha: 'abc123',
        },
      ],
      truncated: false,
    })
  })

  it('paginates through closed PRs until it passes the start of the window', async () => {
    const page1 = Array.from({ length: 100 }, (_, index) => ({
      number: index + 1,
      merged_at: '2026-12-11T10:00:00Z',
      updated_at: '2026-12-11T10:00:00Z',
    }))
    const page2 = [{ number: 101, merged_at: '2026-12-11T10:00:00Z', updated_at: '2026-12-10T10:00:00Z' }]
    mockPullsList.mockResolvedValueOnce({ data: page1 }).mockResolvedValueOnce({ data: page2 })

    const result = await listMergedPullRequests('acme-io/app', { since: '2026-12-11T08:13:00Z' })

    expect(mockPullsList).toHaveBeenCalledTimes(2)
    expect(result.pullRequests).toHaveLength(101)
  })

  it('flags the list as truncated after the last page it reads', async () => {
    const page = Array.from({ length: 100 }, (_, index) => ({
      number: index + 1,
      merged_at: '2026-12-11T10:00:00Z',
      updated_at: '2026-12-11T10:00:00Z',
    }))
    mockPullsList.mockResolvedValue({
      headers: { link: '<https://api.github.com/repositories/1/pulls?page=11>; rel="next"' },
      data: page,
    })

    const result = await listMergedPullRequests('acme-io/app', { since: '2026-12-11T08:13:00Z' })

    expect(mockPullsList).toHaveBeenCalledTimes(10)
    expect(result.pullRequests).toHaveLength(1_000)
    expect(result.truncated).toBe(true)
  })

  it('stops paging once the page is older than the window', async () => {
    const page1 = Array.from({ length: 100 }, (_, index) => ({
      number: index + 1,
      merged_at: '2026-12-11T10:00:00Z',
      updated_at: '2026-12-11T10:00:00Z',
    }))
    const page2 = Array.from({ length: 100 }, (_, index) => ({
      number: index + 101,
      merged_at: '2026-12-10T10:00:00Z',
      updated_at: '2026-12-10T10:00:00Z',
    }))
    mockPullsList.mockResolvedValueOnce({ data: page1 }).mockResolvedValueOnce({ data: page2 })

    const result = await listMergedPullRequests('acme-io/app', { since: '2026-12-11T08:13:00Z' })

    expect(mockPullsList).toHaveBeenCalledTimes(2)
    expect(result.pullRequests).toHaveLength(100)
    expect(result.truncated).toBe(false)
  })

  it('rejects a window whose end is before its start', async () => {
    await expect(
      listMergedPullRequests('acme-io/app', {
        since: '2026-12-12T08:13:00Z',
        until: '2026-12-11T08:13:00Z',
      })
    ).rejects.toThrow('The until timestamp must be after the since timestamp.')
    expect(mockPullsList).not.toHaveBeenCalled()
  })

  it('rejects an invalid since timestamp', async () => {
    await expect(listMergedPullRequests('acme-io/app', { since: 'yesterday' })).rejects.toThrow(
      'Invalid since timestamp'
    )
    expect(mockPullsList).not.toHaveBeenCalled()
  })
})

describe('getPullRequestDetails', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the PR with its files and caps a long patch', async () => {
    mockPullsGet.mockResolvedValue({
      data: {
        number: 7,
        title: 'Add MCP tokens',
        body: null,
        user: { login: 'ana' },
        state: 'closed',
        merged_at: '2026-12-11T10:00:00Z',
        html_url: 'https://github.com/acme-io/app/pull/7',
        base: { ref: 'main' },
        head: { ref: 'mcp-tokens' },
        merge_commit_sha: 'abc123',
      },
    })
    mockListFiles.mockResolvedValue({
      data: [
        {
          filename: 'apps/api/merchants/serializers/eligibility.py',
          status: 'modified',
          additions: 3,
          deletions: 1,
          changes: 4,
          patch: 'x'.repeat(6_001),
        },
        { filename: 'README.md', status: 'modified', additions: 1, deletions: 1, changes: 2, patch: '@@' },
      ],
    })

    const result = await getPullRequestDetails('acme-io/app', 7, { pathPrefix: 'apps/api' })

    expect(mockPullsGet).toHaveBeenCalledTimes(1)
    expect(mockPullsGet).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      pull_number: 7,
      request: NO_SIGNAL,
    })
    expect(mockListFiles).toHaveBeenCalledWith(
      expect.objectContaining({ owner: 'acme-io', repo: 'app', pull_number: 7 })
    )
    expect(result).toMatchObject({
      number: 7,
      title: 'Add MCP tokens',
      body: '',
      author: 'ana',
      baseRef: 'main',
      headRef: 'mcp-tokens',
      mergeCommitSha: 'abc123',
    })
    expect(result.filesTruncated).toBe(false)
    expect(result.files).toHaveLength(1)
    expect(result.files[0]).toMatchObject({
      filename: 'apps/api/merchants/serializers/eligibility.py',
      patchTruncated: true,
    })
    expect(result.files[0].patch).toHaveLength(6_000)
  })
})

describe('listCommits', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists commits for the window with the path and branch filters', async () => {
    mockListCommits.mockResolvedValue({
      data: [
        {
          sha: '82bc5c4d00000000000000000000000000000000',
          html_url: 'https://github.com/acme-io/app/commit/82bc5c4d',
          commit: {
            message: 'Sendcloud: ignore the false status\n\nDetails',
            author: { name: 'Hugo', email: 'hugo@example.com', date: '2026-12-11T15:16:51Z' },
          },
        },
      ],
    })

    const commits = await listCommits('acme-io/app', {
      since: '2026-12-11T08:13:00Z',
      until: '2026-12-12T08:13:00Z',
      path: 'apps/api',
      branch: 'main',
      perPage: 50,
      page: 2,
    })

    expect(mockListCommits).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      sha: 'main',
      path: 'apps/api',
      since: '2026-12-11T08:13:00Z',
      until: '2026-12-12T08:13:00Z',
      per_page: 50,
      page: 2,
    })
    expect(commits).toEqual([
      {
        sha: '82bc5c4d00000000000000000000000000000000',
        shortSha: '82bc5c4',
        author: 'Hugo',
        email: 'hugo@example.com',
        authoredAt: '2026-12-11T15:16:51Z',
        committedAt: '2026-12-11T15:16:51Z',
        date: '2026-12-11T15:16:51Z',
        subject: 'Sendcloud: ignore the false status',
        message: 'Sendcloud: ignore the false status\n\nDetails',
        url: 'https://github.com/acme-io/app/commit/82bc5c4d',
      },
    ])
  })

  it('reports the committer date as date and keeps the author date', async () => {
    mockListCommits.mockResolvedValue({
      data: [
        {
          sha: 'abc123',
          html_url: 'https://github.com/acme-io/app/commit/abc123',
          commit: {
            message: 'Rebased change',
            author: { name: 'Ana', email: 'ana@example.com', date: '2026-12-01T09:00:00Z' },
            committer: { name: 'Ana', email: 'ana@example.com', date: '2026-12-11T09:00:00Z' },
          },
        },
      ],
    })

    const [commit] = await listCommits('acme-io/app', { since: '2026-12-11T08:13:00Z' })

    expect(commit).toMatchObject({
      authoredAt: '2026-12-01T09:00:00Z',
      committedAt: '2026-12-11T09:00:00Z',
      date: '2026-12-11T09:00:00Z',
    })
  })

  it('omits the ref and path filters when they are empty', async () => {
    mockListCommits.mockResolvedValue({ data: [] })

    await listCommits('acme-io/app', { since: '2026-12-11T08:13:00Z' })

    expect(mockListCommits).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      sha: undefined,
      path: undefined,
      since: '2026-12-11T08:13:00Z',
      until: undefined,
      per_page: 50,
      page: 1,
    })
  })
})

describe('getCommit', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the commit with its stats and changed files', async () => {
    mockGetCommit.mockResolvedValue({
      data: {
        sha: 'abc123',
        html_url: 'https://github.com/acme-io/app/commit/abc123',
        commit: {
          message: 'Fix migration',
          author: { name: 'Ana', email: 'ana@example.com', date: '2026-12-11T13:44:23Z' },
        },
        stats: { additions: 2, deletions: 1, total: 3 },
        files: [
          {
            filename: 'apps/accounts/migrations/0146_example.py',
            status: 'modified',
            additions: 2,
            deletions: 1,
            changes: 3,
            patch: '@@',
          },
        ],
      },
    })

    const commit = await getCommit('acme-io/app', 'abc123')

    expect(mockGetCommit).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      ref: 'abc123',
      per_page: 100,
      page: 1,
    })
    expect(commit).toMatchObject({
      sha: 'abc123',
      shortSha: 'abc123',
      author: 'Ana',
      email: 'ana@example.com',
      authoredAt: '2026-12-11T13:44:23Z',
      committedAt: '2026-12-11T13:44:23Z',
      date: '2026-12-11T13:44:23Z',
      subject: 'Fix migration',
      stats: { additions: 2, deletions: 1, total: 3 },
      hasMoreFiles: false,
    })
    expect(commit.files[0]).toMatchObject({
      filename: 'apps/accounts/migrations/0146_example.py',
      patch: '@@',
      patchTruncated: false,
    })
  })

  it('reports another page when GitHub sends a next link', async () => {
    mockGetCommit.mockResolvedValue({
      headers: { link: '<https://api.github.com/repositories/1/commits/abc123?page=3>; rel="next"' },
      data: {
        sha: 'abc123',
        commit: { message: 'Big commit' },
        files: Array.from({ length: 100 }, (_, index) => ({ filename: `f${index}.js` })),
      },
    })

    const commit = await getCommit('acme-io/app', 'abc123', { page: 2 })

    expect(mockGetCommit).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      ref: 'abc123',
      per_page: 100,
      page: 2,
    })
    expect(commit.hasMoreFiles).toBe(true)
  })

  it('stops when GitHub does not send a next link', async () => {
    mockGetCommit.mockResolvedValue({
      data: {
        sha: 'abc123',
        commit: { message: 'Huge commit' },
        files: Array.from({ length: 100 }, (_, index) => ({ filename: `f${index}.js` })),
      },
    })

    const commit = await getCommit('acme-io/app', 'abc123', { page: 30 })

    expect(commit.hasMoreFiles).toBe(false)
  })

  it('filters the files to a path prefix', async () => {
    mockGetCommit.mockResolvedValue({
      data: {
        sha: 'abc123',
        commit: { message: 'Mixed commit' },
        files: [
          { filename: 'apps/api/merchants/views.py' },
          { filename: 'apps/apix/other.py' },
          { filename: 'README.md' },
        ],
      },
    })

    const commit = await getCommit('acme-io/app', 'abc123', { pathPrefix: 'apps/api' })

    expect(commit.files.map(file => file.filename)).toEqual(['apps/api/merchants/views.py'])
  })

  it('handles a very long run of slashes in the path prefix', async () => {
    mockGetCommit.mockResolvedValue({
      data: {
        sha: 'abc123',
        commit: { message: 'Mixed commit' },
        files: [{ filename: 'apps/api/merchants/views.py' }],
      },
    })

    const commit = await getCommit('acme-io/app', 'abc123', { pathPrefix: `${'/'.repeat(10_000)}x` })

    expect(commit.files).toEqual([])
  })
})

describe('createPullRequestReview', () => {
  beforeEach(() => vi.clearAllMocks())

  it('submits the review with body, event and comments', async () => {
    mockCreateReview.mockResolvedValue({ data: { id: 1 } })

    await createPullRequestReview('acme-io/app', 7, {
      commitId: 'deadbeef',
      body: 'Summary',
      event: 'COMMENT',
      comments: [{ path: 'a.js', line: 3, side: 'RIGHT', body: 'careful here' }],
    })

    expect(mockCreateReview).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      pull_number: 7,
      commit_id: 'deadbeef',
      body: 'Summary',
      event: 'COMMENT',
      comments: [{ path: 'a.js', line: 3, side: 'RIGHT', body: 'careful here' }],
    })
  })

  it('omits the comments key when there are none', async () => {
    mockCreateReview.mockResolvedValue({ data: { id: 1 } })

    await createPullRequestReview('acme-io/app', 7, { commitId: 'sha', body: 'LGTM', event: 'APPROVE' })

    expect(mockCreateReview).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      pull_number: 7,
      commit_id: 'sha',
      body: 'LGTM',
      event: 'APPROVE',
    })
  })
})

describe('createIssueComment', () => {
  beforeEach(() => vi.clearAllMocks())

  it('posts a comment on the PR conversation', async () => {
    mockCreateComment.mockResolvedValue({ data: { id: 2 } })

    await createIssueComment('acme-io/app', 7, 'Could not complete the review.')

    expect(mockCreateComment).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      issue_number: 7,
      body: 'Could not complete the review.',
    })
  })
})

describe('updateIssueComment', () => {
  beforeEach(() => vi.clearAllMocks())

  it('edits an existing PR conversation comment in place', async () => {
    mockUpdateComment.mockResolvedValue({ data: { id: 55, body: 'Updated walkthrough' } })

    const comment = await updateIssueComment('acme-io/app', 55, 'Updated walkthrough')

    expect(comment).toEqual({ id: 55, body: 'Updated walkthrough' })
    expect(mockUpdateComment).toHaveBeenCalledTimes(1)
    expect(mockUpdateComment).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      comment_id: 55,
      body: 'Updated walkthrough',
    })
  })
})

describe('listIssueComments', () => {
  beforeEach(() => vi.clearAllMocks())

  it('fetches the PR conversation comments, paginated', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({ id: i }))
    mockListComments.mockResolvedValueOnce({ data: page1 }).mockResolvedValueOnce({ data: [{ id: 100 }] })

    const comments = await listIssueComments('acme-io/app', 7)

    expect(comments).toHaveLength(101)
    expect(mockListComments).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      issue_number: 7,
      per_page: 100,
      page: 1,
    })
  })
})

describe('listReviewComments', () => {
  beforeEach(() => vi.clearAllMocks())

  it('fetches the PR review comments, paginated', async () => {
    mockListReviewComments.mockResolvedValue({ data: [{ id: 200, in_reply_to_id: null }] })

    const comments = await listReviewComments('acme-io/app', 7)

    expect(comments).toEqual([{ id: 200, in_reply_to_id: null }])
    expect(mockListReviewComments).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      pull_number: 7,
      per_page: 100,
      page: 1,
    })
  })
})

describe('listCommentsOfReview', () => {
  beforeEach(() => vi.clearAllMocks())

  it('fetches the comments of one review across pages', async () => {
    const firstPage = Array.from({ length: 100 }, (_, i) => ({ id: i }))
    mockListCommentsForReview
      .mockResolvedValueOnce({ data: firstPage })
      .mockResolvedValueOnce({ data: [{ id: 100, path: 'src/cart.js' }] })

    const comments = await listCommentsOfReview('acme-io/app', 7, 4100)

    expect(comments).toHaveLength(101)
    expect(comments.at(-1)).toEqual({ id: 100, path: 'src/cart.js' })
    expect(mockListCommentsForReview).toHaveBeenCalledTimes(2)
    expect(mockListCommentsForReview).toHaveBeenLastCalledWith({
      owner: 'acme-io',
      repo: 'app',
      pull_number: 7,
      review_id: 4100,
      per_page: 100,
      page: 2,
    })
  })
})

describe('listPullRequestReviews', () => {
  beforeEach(() => vi.clearAllMocks())

  it('fetches every review of the PR across pages', async () => {
    const firstPage = Array.from({ length: 100 }, (_, i) => ({ id: i }))
    mockListReviews.mockResolvedValueOnce({ data: firstPage }).mockResolvedValueOnce({ data: [{ id: 100 }] })

    const reviews = await listPullRequestReviews('acme-io/app', 7)

    expect(reviews).toHaveLength(101)
    expect(mockListReviews).toHaveBeenCalledTimes(2)
    expect(mockListReviews).toHaveBeenLastCalledWith({
      owner: 'acme-io',
      repo: 'app',
      pull_number: 7,
      per_page: 100,
      page: 2,
    })
  })
})

describe('listReviewThreads', () => {
  beforeEach(() => vi.clearAllMocks())

  function threadNode(id, overrides = {}) {
    return {
      id,
      isResolved: false,
      isOutdated: false,
      resolvedBy: null,
      path: 'src/cart.js',
      line: 12,
      originalLine: 10,
      comments: { pageInfo: { hasNextPage: false }, nodes: [] },
      ...overrides,
    }
  }

  function threadsPage(nodes, { hasNextPage = false, endCursor = null, state = 'OPEN', ...pr } = {}) {
    return {
      repository: {
        pullRequest: {
          state,
          mergedAt: null,
          closedAt: null,
          updatedAt: '2027-01-01T10:00:00Z',
          ...pr,
          reviewThreads: { pageInfo: { hasNextPage, endCursor }, nodes },
        },
      },
    }
  }

  it('returns each thread with who resolved it, its location and every comment with its author association, link and dates', async () => {
    mockGraphql.mockResolvedValue(
      threadsPage([
        threadNode('PRRT_a', {
          isResolved: true,
          resolvedBy: { login: 'dev' },
          comments: {
            pageInfo: { hasNextPage: false },
            nodes: [
              {
                fullDatabaseId: '4224005529',
                author: { login: 'soporti-bot' },
                authorAssociation: 'NONE',
                body: '**[major]** bug',
                url: 'https://github.com/acme/shop/pull/7#discussion_r4224005529',
                createdAt: '2027-01-01T09:00:00Z',
                updatedAt: '2027-01-01T09:05:00Z',
              },
              {
                fullDatabaseId: '4224005530',
                author: { login: 'dev' },
                authorAssociation: 'MEMBER',
                body: 'fixed',
                url: 'https://github.com/acme/shop/pull/7#discussion_r4224005530',
                createdAt: '2027-01-01T09:30:00Z',
                updatedAt: '2027-01-01T09:30:00Z',
              },
            ],
          },
        }),
        threadNode('PRRT_b', {
          isOutdated: true,
          path: 'src/b.js',
          line: null,
          originalLine: 4,
          comments: { pageInfo: { hasNextPage: false }, nodes: [{ author: null, body: null }] },
        }),
      ])
    )

    const { threads } = await listReviewThreads('acme/shop', 7)

    expect(threads).toEqual([
      {
        id: 'PRRT_a',
        isResolved: true,
        isOutdated: false,
        resolvedBy: 'dev',
        path: 'src/cart.js',
        line: 12,
        hasAllComments: true,
        comments: [
          {
            databaseId: '4224005529',
            author: 'soporti-bot',
            authorAssociation: 'NONE',
            body: '**[major]** bug',
            url: 'https://github.com/acme/shop/pull/7#discussion_r4224005529',
            createdAt: '2027-01-01T09:00:00Z',
            updatedAt: '2027-01-01T09:05:00Z',
          },
          {
            databaseId: '4224005530',
            author: 'dev',
            authorAssociation: 'MEMBER',
            body: 'fixed',
            url: 'https://github.com/acme/shop/pull/7#discussion_r4224005530',
            createdAt: '2027-01-01T09:30:00Z',
            updatedAt: '2027-01-01T09:30:00Z',
          },
        ],
      },
      {
        id: 'PRRT_b',
        isResolved: false,
        isOutdated: true,
        resolvedBy: null,
        path: 'src/b.js',
        line: 4,
        hasAllComments: true,
        comments: [
          {
            databaseId: null,
            author: '',
            authorAssociation: null,
            body: '',
            url: null,
            createdAt: null,
            updatedAt: null,
          },
        ],
      },
    ])
  })

  it('reads every page of a PR with more than 100 threads, oldest first, following the cursor GitHub returns', async () => {
    const firstPage = Array.from({ length: 100 }, (_, index) => threadNode(`PRRT_${index}`))
    mockGraphql
      .mockResolvedValueOnce(threadsPage(firstPage, { hasNextPage: true, endCursor: 'cursor-100' }))
      .mockResolvedValueOnce(threadsPage([threadNode('PRRT_100')]))

    const { threads } = await listReviewThreads('acme/shop', 7)

    expect(threads).toHaveLength(101)
    expect(threads[0].id).toBe('PRRT_0')
    expect(threads.at(-1).id).toBe('PRRT_100')
    expect(mockGraphql).toHaveBeenCalledTimes(2)
    expect(mockGraphql.mock.calls.map(([, variables]) => variables)).toEqual([
      { owner: 'acme', repo: 'shop', number: 7, cursor: null },
      { owner: 'acme', repo: 'shop', number: 7, cursor: 'cursor-100' },
    ])
    expect(mockGraphql.mock.calls[0][0]).toContain('reviewThreads(first: 100, after: $cursor)')
  })

  it('fails the read when a page says more threads follow but gives no cursor to reach them', async () => {
    mockGraphql.mockResolvedValue(threadsPage([threadNode('PRRT_0')], { hasNextPage: true, endCursor: null }))

    await expect(listReviewThreads('acme/shop', 7)).rejects.toThrow(
      'Could not read every review thread of acme/shop#7.'
    )
    expect(mockGraphql).toHaveBeenCalledTimes(1)
  })

  it('fails the whole read when a later page fails, instead of returning the threads of the first one', async () => {
    mockGraphql
      .mockResolvedValueOnce(threadsPage([threadNode('PRRT_0')], { hasNextPage: true, endCursor: 'cursor-100' }))
      .mockRejectedValueOnce(new Error('GraphQL rate limit'))

    await expect(listReviewThreads('acme/shop', 7)).rejects.toThrow('GraphQL rate limit')
  })

  it('fails when the PR cannot be read, instead of reading it as a PR without threads', async () => {
    mockGraphql.mockResolvedValue({ repository: null })

    await expect(listReviewThreads('acme/shop', 7)).rejects.toThrow('Could not read the pull request acme/shop#7.')
  })

  it('flags a thread whose comments did not all come back, so nobody takes a missing one for a deleted one', async () => {
    mockGraphql.mockResolvedValue(
      threadsPage([
        threadNode('PRRT_long', { comments: { pageInfo: { hasNextPage: true }, nodes: [] } }),
        threadNode('PRRT_unknown', { comments: null }),
      ])
    )

    const { threads } = await listReviewThreads('acme/shop', 7)

    expect(threads.map(({ id, hasAllComments }) => [id, hasAllComments])).toEqual([
      ['PRRT_long', false],
      ['PRRT_unknown', false],
    ])
  })

  it('returns the state of the PR the same query read, as the REST API names it', async () => {
    mockGraphql.mockResolvedValueOnce(threadsPage([])).mockResolvedValueOnce(
      threadsPage([], {
        state: 'MERGED',
        mergedAt: '2027-01-01T11:00:00Z',
        closedAt: '2027-01-01T11:00:00Z',
        updatedAt: '2027-01-01T11:00:01Z',
      })
    )

    const open = await listReviewThreads('acme/shop', 7)
    const merged = await listReviewThreads('acme/shop', 8)

    expect(open.pullRequest).toEqual({
      number: 7,
      state: 'open',
      merged_at: null,
      closed_at: null,
      updated_at: '2027-01-01T10:00:00Z',
    })
    expect(merged.pullRequest).toEqual({
      number: 8,
      state: 'closed',
      merged_at: '2027-01-01T11:00:00Z',
      closed_at: '2027-01-01T11:00:00Z',
      updated_at: '2027-01-01T11:00:01Z',
    })
  })
})

describe('updateReviewComment', () => {
  beforeEach(() => vi.clearAllMocks())

  it('edits an inline review comment in place, by its 64-bit id', async () => {
    mockUpdateReviewComment.mockResolvedValue({ data: { id: 4224005529, body: 'Edited finding' } })

    const comment = await updateReviewComment('acme-io/app', '4224005529', 'Edited finding')

    expect(comment).toEqual({ id: 4224005529, body: 'Edited finding' })
    expect(mockUpdateReviewComment).toHaveBeenCalledTimes(1)
    expect(mockUpdateReviewComment).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      comment_id: '4224005529',
      body: 'Edited finding',
    })
  })
})

describe('resolveReviewThread', () => {
  beforeEach(() => vi.clearAllMocks())

  it('resolves a review thread by its node id', async () => {
    mockGraphql.mockResolvedValue({ resolveReviewThread: { thread: { id: 'PRRT_a' } } })

    await resolveReviewThread('PRRT_a')

    expect(mockGraphql).toHaveBeenCalledTimes(1)
    expect(mockGraphql).toHaveBeenCalledWith(expect.stringContaining('resolveReviewThread(input: { threadId'), {
      threadId: 'PRRT_a',
    })
  })

  it('surfaces a mutation failure to the caller', async () => {
    mockGraphql.mockRejectedValue(new Error('Resource not accessible by integration'))

    await expect(resolveReviewThread('PRRT_a')).rejects.toThrow('Resource not accessible by integration')
  })
})

describe('compareCommits', () => {
  beforeEach(() => vi.clearAllMocks())

  it('compares the two commits and returns the status, how many commits the head is ahead and the changed files', async () => {
    mockCompareCommitsWithBasehead.mockResolvedValue({
      data: {
        status: 'ahead',
        ahead_by: 3,
        files: [{ filename: 'src/a.js', patch: '@@' }],
        commits: [],
        merge_base_commit: { sha: 'base000' },
      },
    })

    const comparison = await compareCommits('acme-io/app', 'aaa111', 'bbb222')

    expect(comparison).toEqual({
      status: 'ahead',
      aheadBy: 3,
      files: [{ filename: 'src/a.js', patch: '@@' }],
      mergeBaseSha: 'base000',
    })
    expect(mockCompareCommitsWithBasehead).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      basehead: 'aaa111...bbb222',
    })
  })

  it('returns no files when the comparison lists none', async () => {
    mockCompareCommitsWithBasehead.mockResolvedValue({ data: { status: 'identical' } })

    expect(await compareCommits('acme-io/app', 'aaa111', 'aaa111')).toEqual({
      status: 'identical',
      aheadBy: 0,
      files: [],
      mergeBaseSha: null,
    })
  })
})

describe('listCheckRuns', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists the check runs of the ref with their output', async () => {
    mockListForRef.mockResolvedValue({
      data: {
        total_count: 2,
        check_runs: [
          {
            name: 'lint',
            status: 'completed',
            conclusion: 'failure',
            output: { title: '2 problems', summary: 'src/a.js:3 no-unused-vars' },
          },
          { name: 'test', status: 'in_progress', conclusion: null, output: {} },
        ],
      },
    })

    const runs = await listCheckRuns('acme-io/app', 'bbb222')

    expect(runs).toEqual([
      {
        name: 'lint',
        status: 'completed',
        conclusion: 'failure',
        title: '2 problems',
        summary: 'src/a.js:3 no-unused-vars',
      },
      { name: 'test', status: 'in_progress', conclusion: null, title: '', summary: '' },
    ])
    expect(mockListForRef).toHaveBeenCalledTimes(1)
    expect(mockListForRef).toHaveBeenCalledWith({ owner: 'acme-io', repo: 'app', ref: 'bbb222', per_page: 100 })
  })

  it('returns no runs when the response lists none', async () => {
    mockListForRef.mockResolvedValue({ data: { total_count: 0 } })

    expect(await listCheckRuns('acme-io/app', 'bbb222')).toEqual([])
  })
})

describe('listCommitStatuses', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists the latest status of each context on the ref', async () => {
    mockGetCombinedStatusForRef.mockResolvedValue({
      data: {
        state: 'failure',
        statuses: [
          { context: 'ci/circleci', state: 'failure', description: 'Your tests failed' },
          { context: 'deploy/preview', state: 'pending', description: null },
        ],
      },
    })

    const statuses = await listCommitStatuses('acme-io/app', 'bbb222')

    expect(statuses).toEqual([
      { context: 'ci/circleci', state: 'failure', description: 'Your tests failed' },
      { context: 'deploy/preview', state: 'pending', description: '' },
    ])
    expect(mockGetCombinedStatusForRef).toHaveBeenCalledTimes(1)
    expect(mockGetCombinedStatusForRef).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      ref: 'bbb222',
      per_page: 100,
    })
  })

  it('returns no statuses when the response lists none', async () => {
    mockGetCombinedStatusForRef.mockResolvedValue({ data: { state: 'pending' } })

    expect(await listCommitStatuses('acme-io/app', 'bbb222')).toEqual([])
  })
})

describe('createIssueReaction', () => {
  beforeEach(() => vi.clearAllMocks())

  it('adds the reaction to the PR and returns it', async () => {
    mockCreateForIssue.mockResolvedValue({ data: { id: 9001, content: 'eyes' } })

    const reaction = await createIssueReaction('acme-io/app', 7, 'eyes')

    expect(reaction).toEqual({ id: 9001, content: 'eyes' })
    expect(mockCreateForIssue).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      issue_number: 7,
      content: 'eyes',
    })
  })
})

describe('deleteIssueReaction', () => {
  beforeEach(() => vi.clearAllMocks())

  it('removes the reaction from the PR', async () => {
    mockDeleteForIssue.mockResolvedValue({})

    await deleteIssueReaction('acme-io/app', 7, 9001)

    expect(mockDeleteForIssue).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      issue_number: 7,
      reaction_id: 9001,
    })
  })
})

describe('createIssueCommentReaction', () => {
  beforeEach(() => vi.clearAllMocks())

  it('adds the reaction to a PR conversation comment and returns it', async () => {
    mockCreateForIssueComment.mockResolvedValue({ data: { id: 31, content: 'eyes' } })

    const reaction = await createIssueCommentReaction('acme-io/app', 300, 'eyes')

    expect(reaction).toEqual({ id: 31, content: 'eyes' })
    expect(mockCreateForIssueComment).toHaveBeenCalledTimes(1)
    expect(mockCreateForIssueComment).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      comment_id: 300,
      content: 'eyes',
    })
  })
})

describe('createReviewCommentReaction', () => {
  beforeEach(() => vi.clearAllMocks())

  it('adds the reaction to a review thread comment and returns it', async () => {
    mockCreateForPullRequestReviewComment.mockResolvedValue({ data: { id: 32, content: 'eyes' } })

    const reaction = await createReviewCommentReaction('acme-io/app', 400, 'eyes')

    expect(reaction).toEqual({ id: 32, content: 'eyes' })
    expect(mockCreateForPullRequestReviewComment).toHaveBeenCalledTimes(1)
    expect(mockCreateForPullRequestReviewComment).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      comment_id: 400,
      content: 'eyes',
    })
  })
})

describe('createReviewCommentReply', () => {
  beforeEach(() => vi.clearAllMocks())

  it('replies inside the review thread of the given comment', async () => {
    mockCreateReplyForReviewComment.mockResolvedValue({ data: { id: 300 } })

    const reply = await createReviewCommentReply('acme-io/app', 7, 200, 'La HU dice X.')

    expect(reply).toEqual({ id: 300 })
    expect(mockCreateReplyForReviewComment).toHaveBeenCalledWith({
      owner: 'acme-io',
      repo: 'app',
      pull_number: 7,
      comment_id: 200,
      body: 'La HU dice X.',
    })
  })
})

describe('getRepository', () => {
  it('returns the full name of a repo the token can read', async () => {
    mockReposGet.mockResolvedValue({ data: { full_name: 'acme/docs', private: true } })
    const { getRepository } = await import('./client.js')

    expect(await getRepository('acme/docs')).toEqual({ fullName: 'acme/docs' })
    expect(mockReposGet).toHaveBeenCalledWith({ owner: 'acme', repo: 'docs' })
  })
})

describe('getFileText', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the raw text of a file at a ref', async () => {
    mockGetContent.mockResolvedValue({ data: '# Frontend\n\nNo inline styles.' })

    expect(await getFileText('acme/skills', 'agents/frontend.md', 'main')).toBe('# Frontend\n\nNo inline styles.')
    expect(mockGetContent).toHaveBeenCalledTimes(1)
    expect(mockGetContent).toHaveBeenCalledWith({
      owner: 'acme',
      repo: 'skills',
      path: 'agents/frontend.md',
      ref: 'main',
      mediaType: { format: 'raw' },
    })
  })
})

describe('listPathReviewers', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads who reviewed the pull requests behind the commits of every path since a date, in one query', async () => {
    mockGraphql.mockResolvedValue({
      repository: {
        object: {
          f0: {
            nodes: [
              {
                associatedPullRequests: {
                  nodes: [{ number: 12, reviews: { nodes: [{ author: { login: 'ana' } }, { author: null }] } }],
                },
              },
              { associatedPullRequests: { nodes: [] } },
            ],
          },
          f1: { nodes: [] },
        },
      },
    })

    const result = await listPathReviewers('acme-io/app', 'main', ['src/a.js', 'src/new.js'], {
      since: '2025-11-23T00:00:00.000Z',
    })

    expect(result).toEqual([
      { path: 'src/a.js', pullRequests: [{ number: 12, reviewers: ['ana'] }] },
      { path: 'src/new.js', pullRequests: [] },
    ])
    const [query, variables] = mockGraphql.mock.calls[0]
    expect(query).toContain('f1: history(first: 20, path: $p1, since: $since)')
    expect(variables).toEqual({
      owner: 'acme-io',
      repo: 'app',
      ref: 'main',
      since: '2025-11-23T00:00:00.000Z',
      p0: 'src/a.js',
      p1: 'src/new.js',
    })
  })

  it('returns no pull requests when the ref is missing, and asks nothing without paths', async () => {
    mockGraphql.mockResolvedValue({ repository: { object: null } })

    expect(await listPathReviewers('acme-io/app', 'gone', ['src/a.js'], { since: 'x' })).toEqual([
      { path: 'src/a.js', pullRequests: [] },
    ])
    expect(await listPathReviewers('acme-io/app', 'main', [], { since: 'x' })).toEqual([])
    expect(mockGraphql).toHaveBeenCalledTimes(1)
  })
})

describe('listCollaborators', () => {
  beforeEach(() => vi.clearAllMocks())

  it('lists who reviewed the pull requests of a person and whose pull requests they reviewed, once each', async () => {
    mockGraphql.mockResolvedValue({
      authored: {
        nodes: [{ reviews: { nodes: [{ author: { login: 'ana' } }, { author: { login: 'luis' } }] } }, {}],
      },
      reviewed: { nodes: [{ author: { login: 'ana' } }, { author: { login: 'marta' } }, { author: null }] },
    })

    expect(await listCollaborators('acme-io', 'dev', '2026-05-27')).toEqual(['ana', 'luis', 'marta'])
    expect(mockGraphql.mock.calls[0][1]).toEqual({
      authored: 'is:pr user:acme-io author:dev updated:>=2026-05-27',
      reviewed: 'is:pr user:acme-io reviewed-by:dev -author:dev updated:>=2026-05-27',
    })
  })

  it('lists nobody when the searches find nothing', async () => {
    mockGraphql.mockResolvedValue({ authored: null, reviewed: null })

    expect(await listCollaborators('acme-io', 'dev', '2026-05-27')).toEqual([])
  })
})

describe('countReviewsSince', () => {
  beforeEach(() => vi.clearAllMocks())

  it('counts the PRs each person reviewed since the date in one query', async () => {
    mockGraphql.mockResolvedValue({ r0: { issueCount: 4 }, r1: null })

    const counts = await countReviewsSince('acme-io', ['ana', 'luis'], '2026-10-21')

    expect(counts).toEqual(
      new Map([
        ['ana', 4],
        ['luis', 0],
      ])
    )
    const [query, variables] = mockGraphql.mock.calls[0]
    expect(query).toContain('r1: search(query: $q1, type: ISSUE, first: 1) { issueCount }')
    expect(variables.q0).toBe('is:pr user:acme-io reviewed-by:ana -author:ana updated:>=2026-10-21')
  })

  it('does not query GitHub without people', async () => {
    expect(await countReviewsSince('acme-io', [], '2026-10-21')).toEqual(new Map())
    expect(mockGraphql).not.toHaveBeenCalled()
  })
})

describe('searchReviewedPullRequests', () => {
  beforeEach(() => vi.clearAllMocks())

  function node(number, overrides = {}) {
    return {
      number,
      title: `PR ${number}`,
      state: 'MERGED',
      createdAt: '2026-11-28T10:00:00Z',
      updatedAt: '2026-12-03T10:00:00Z',
      mergedAt: '2026-12-03T10:00:00Z',
      closedAt: '2026-12-03T10:00:00Z',
      additions: 10,
      deletions: 2,
      changedFiles: 3,
      headRefName: 'fix/total',
      headRefOid: 'deadbeef',
      repository: { nameWithOwner: 'acme/shop' },
      ...overrides,
    }
  }

  function page(nodes, { issueCount = nodes.length, endCursor = null } = {}) {
    return { search: { issueCount, pageInfo: { hasNextPage: Boolean(endCursor), endCursor }, nodes } }
  }

  it('finds the pull requests the login reviewed that were updated in the window, page by page, oldest first', async () => {
    mockGraphql
      .mockResolvedValueOnce(page([node(1)], { issueCount: 2, endCursor: 'c1' }))
      .mockResolvedValueOnce(page([node(2, { state: 'OPEN', mergedAt: null, closedAt: null }), {}], { issueCount: 2 }))

    const from = new Date('2026-12-01T00:00:00Z')
    const to = new Date('2026-12-08T00:00:00Z')
    const found = await searchReviewedPullRequests('soporti-bot', { from, to })

    expect(mockGraphql).toHaveBeenCalledTimes(2)
    expect(mockGraphql.mock.calls[0][1]).toEqual({
      query:
        'is:pr reviewed-by:soporti-bot updated:2026-12-01T00:00:00.000Z..2026-12-08T00:00:00.000Z sort:updated-asc',
      cursor: null,
    })
    expect(mockGraphql.mock.calls[1][1].cursor).toBe('c1')
    expect(found.total).toBe(2)
    expect(found.pullRequests).toEqual([
      {
        repoFullName: 'acme/shop',
        pullRequest: {
          number: 1,
          title: 'PR 1',
          state: 'closed',
          created_at: '2026-11-28T10:00:00Z',
          updated_at: '2026-12-03T10:00:00Z',
          merged_at: '2026-12-03T10:00:00Z',
          closed_at: '2026-12-03T10:00:00Z',
          additions: 10,
          deletions: 2,
          changed_files: 3,
          head: { ref: 'fix/total', sha: 'deadbeef' },
        },
      },
      expect.objectContaining({ pullRequest: expect.objectContaining({ number: 2, state: 'open', merged_at: null }) }),
    ])
  })

  it('leaves the end of the last window open', async () => {
    mockGraphql.mockResolvedValueOnce(page([]))

    await searchReviewedPullRequests('soporti-bot', { from: new Date('2026-12-29T00:00:00Z'), to: null })

    expect(mockGraphql.mock.calls[0][1].query).toBe(
      'is:pr reviewed-by:soporti-bot updated:>=2026-12-29T00:00:00.000Z sort:updated-asc'
    )
  })

  it('returns no pull requests when the window has more than github serves, so it can be split', async () => {
    mockGraphql.mockResolvedValueOnce(page([node(1)], { issueCount: 1001, endCursor: 'c1' }))

    const found = await searchReviewedPullRequests('soporti-bot', { from: new Date('2026-12-01T00:00:00Z'), to: null })

    expect(found).toEqual({ total: 1001, pullRequests: null })
    expect(mockGraphql).toHaveBeenCalledTimes(1)
  })
})

describe('getRateLimits', () => {
  it('returns what is left of the rest and graphql limits and when each renews', async () => {
    mockRateLimitGet.mockResolvedValue({
      data: {
        resources: {
          core: { limit: 5000, used: 4200, remaining: 800, reset: 1798800000 },
          graphql: { limit: 5000, used: 10, remaining: 4990, reset: 1798801000 },
          search: { limit: 30, used: 0, remaining: 30, reset: 1798800060 },
        },
      },
    })

    expect(await getRateLimits()).toEqual([
      { remaining: 800, reset: 1798800000 },
      { remaining: 4990, reset: 1798801000 },
    ])
  })
})

describe('canPushToRepository', () => {
  beforeEach(() => vi.clearAllMocks())

  it('is true for admin and write access', async () => {
    mockGetCollaboratorPermissionLevel.mockResolvedValue({ data: { permission: 'write' } })

    expect(await canPushToRepository('acme-io/app', 'ana')).toBe(true)
    expect(mockGetCollaboratorPermissionLevel).toHaveBeenCalledWith({ owner: 'acme-io', repo: 'app', username: 'ana' })
  })

  it('is false for read access and for unknown people', async () => {
    mockGetCollaboratorPermissionLevel.mockResolvedValueOnce({ data: { permission: 'read' } })
    expect(await canPushToRepository('acme-io/app', 'ana')).toBe(false)

    mockGetCollaboratorPermissionLevel.mockRejectedValueOnce(Object.assign(new Error('Not Found'), { status: 404 }))
    expect(await canPushToRepository('acme-io/app', 'ghost')).toBe(false)
  })

  it('rethrows other errors', async () => {
    mockGetCollaboratorPermissionLevel.mockRejectedValue(Object.assign(new Error('Forbidden'), { status: 403 }))

    await expect(canPushToRepository('acme-io/app', 'ana')).rejects.toThrow('Forbidden')
  })
})

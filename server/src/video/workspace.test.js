import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../repo-pool/index.js', () => {
  return {
    pool: { acquireWorktree: vi.fn() },
    filterExistingFiles: vi.fn(),
    filterExistingFilesAt: vi.fn(),
    readBinaryFile: vi.fn(),
    readBinaryFileAt: vi.fn(),
  }
})

const { pool, filterExistingFiles, filterExistingFilesAt, readBinaryFile, readBinaryFileAt } =
  await import('../repo-pool/index.js')
const { describeUnreadBranch, filterExistingFilesIn, readBinaryFileIn, withBriefWorkspace } =
  await import('./workspace.js')
const { VIDEO_SOURCE_PULL_REQUEST } = await import('../constants.js')

const REPO = 'acme/shop'
const OTHER_REPO = 'acme/ui'
const LOGO = 'logo.svg'
const READ_LIMIT = { maxBytes: 10 }
const BRANCH_FILE = 'src/a.ts'
const DEFAULT_BRANCH_FILE = 'src/b.ts'
const FAILURE = 'aborted'
const WORKTREE_FAILURE = 'Worktree failed'
const BRANCH_CONTENT = 'branch'
const DEFAULT_BRANCH_CONTENT = 'main'
const PULL_REQUEST_NUMBER = 482
const BRIEF = {
  repos: [REPO, OTHER_REPO],
  source: { kind: VIDEO_SOURCE_PULL_REQUEST, repo: REPO, number: PULL_REQUEST_NUMBER },
}
const WORKTREE = `/tmp/soporti-repos/acme--shop--pr-${PULL_REQUEST_NUMBER}-abc123`

beforeEach(() => {
  vi.clearAllMocks()

  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('withBriefWorkspace', () => {
  it('reads every repo on its default branch when the brief has no pull request', async () => {
    const result = await withBriefWorkspace({ repos: [REPO], source: null }, async workspace => workspace)

    expect(result.workspaceFor).toBeNull()
    expect(describeUnreadBranch(BRIEF, result)).toBeNull()
    expect(pool.acquireWorktree).not.toHaveBeenCalled()
  })

  it('reads the repo of the pull request at its branch and releases the copy at the end', async () => {
    const release = vi.fn()

    pool.acquireWorktree.mockResolvedValue({ localPath: WORKTREE, release })

    const paths = await withBriefWorkspace(BRIEF, async ({ workspaceFor }) => {
      expect(release).not.toHaveBeenCalled()

      return [workspaceFor(REPO), workspaceFor(OTHER_REPO)]
    })

    expect(paths).toEqual([WORKTREE, null])
    expect(pool.acquireWorktree).toHaveBeenCalledTimes(1)
    expect(pool.acquireWorktree).toHaveBeenCalledWith(REPO, PULL_REQUEST_NUMBER)
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('releases the copy when the work fails or is cancelled', async () => {
    const release = vi.fn()

    pool.acquireWorktree.mockResolvedValue({ localPath: WORKTREE, release })

    await expect(
      withBriefWorkspace(BRIEF, async () => {
        throw new Error(FAILURE)
      })
    ).rejects.toThrow(FAILURE)

    expect(release).toHaveBeenCalledTimes(1)
  })

  it('falls back to the default branch and says so when the branch cannot be checked out', async () => {
    pool.acquireWorktree.mockRejectedValue(new Error(WORKTREE_FAILURE))

    const workspace = await withBriefWorkspace(BRIEF, async current => current)

    expect(workspace.workspaceFor).toBeNull()
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith(
      '[videos] Failed to check out the branch of a pull request:',
      `${REPO}#${PULL_REQUEST_NUMBER}`,
      WORKTREE_FAILURE
    )
    expect(describeUnreadBranch(BRIEF, workspace)).toBe(
      `Soporti could not read the branch of pull request #${PULL_REQUEST_NUMBER}, so it read ${REPO} as it is on its default branch.`
    )
  })
})

describe('reading files in a workspace', () => {
  it('reads the checked out branch of the repo it holds and the default branch of the others', async () => {
    const workspaceFor = repo => (repo === REPO ? WORKTREE : null)

    filterExistingFilesAt.mockResolvedValue([BRANCH_FILE])
    filterExistingFiles.mockResolvedValue([DEFAULT_BRANCH_FILE])
    readBinaryFileAt.mockResolvedValue(Buffer.from(BRANCH_CONTENT))
    readBinaryFile.mockResolvedValue(Buffer.from(DEFAULT_BRANCH_CONTENT))

    expect(await filterExistingFilesIn(workspaceFor, REPO, [BRANCH_FILE])).toEqual([BRANCH_FILE])
    expect(await filterExistingFilesIn(workspaceFor, OTHER_REPO, [DEFAULT_BRANCH_FILE])).toEqual([DEFAULT_BRANCH_FILE])
    expect(String(await readBinaryFileIn(workspaceFor, REPO, LOGO, READ_LIMIT))).toBe(BRANCH_CONTENT)
    expect(String(await readBinaryFileIn(null, REPO, LOGO, READ_LIMIT))).toBe(DEFAULT_BRANCH_CONTENT)

    expect(filterExistingFilesAt).toHaveBeenCalledTimes(1)
    expect(filterExistingFilesAt).toHaveBeenCalledWith(WORKTREE, [BRANCH_FILE])
    expect(filterExistingFiles).toHaveBeenCalledTimes(1)
    expect(filterExistingFiles).toHaveBeenCalledWith(OTHER_REPO, [DEFAULT_BRANCH_FILE])
    expect(readBinaryFileAt).toHaveBeenCalledTimes(1)
    expect(readBinaryFileAt).toHaveBeenCalledWith(WORKTREE, LOGO, READ_LIMIT)
    expect(readBinaryFile).toHaveBeenCalledTimes(1)
    expect(readBinaryFile).toHaveBeenCalledWith(REPO, LOGO, READ_LIMIT)
  })
})

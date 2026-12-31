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

const PULL_REQUEST_NUMBER = 482
const BRIEF = {
  repos: ['acme/shop', 'acme/ui'],
  source: { kind: 'pull-request', repo: 'acme/shop', number: PULL_REQUEST_NUMBER },
}
const WORKTREE = `/tmp/soporti-repos/acme--shop--pr-${PULL_REQUEST_NUMBER}-abc123`

beforeEach(() => {
  vi.clearAllMocks()

  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('withBriefWorkspace', () => {
  it('reads every repo on its default branch when the brief has no pull request', async () => {
    const result = await withBriefWorkspace({ repos: ['acme/shop'], source: null }, async workspace => workspace)

    expect(result.workspaceFor).toBeNull()
    expect(describeUnreadBranch(BRIEF, result)).toBeNull()
    expect(pool.acquireWorktree).not.toHaveBeenCalled()
  })

  it('reads the repo of the pull request at its branch and releases the copy at the end', async () => {
    const release = vi.fn()

    pool.acquireWorktree.mockResolvedValue({ localPath: WORKTREE, release })

    const paths = await withBriefWorkspace(BRIEF, async ({ workspaceFor }) => {
      expect(release).not.toHaveBeenCalled()

      return [workspaceFor('acme/shop'), workspaceFor('acme/ui')]
    })

    expect(paths).toEqual([WORKTREE, null])
    expect(pool.acquireWorktree).toHaveBeenCalledTimes(1)
    expect(pool.acquireWorktree).toHaveBeenCalledWith('acme/shop', PULL_REQUEST_NUMBER)
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('releases the copy when the work fails or is cancelled', async () => {
    const release = vi.fn()

    pool.acquireWorktree.mockResolvedValue({ localPath: WORKTREE, release })

    await expect(
      withBriefWorkspace(BRIEF, async () => {
        throw new Error('aborted')
      })
    ).rejects.toThrow('aborted')

    expect(release).toHaveBeenCalledTimes(1)
  })

  it('falls back to the default branch and says so when the branch cannot be checked out', async () => {
    pool.acquireWorktree.mockRejectedValue(new Error('Worktree failed'))

    const workspace = await withBriefWorkspace(BRIEF, async current => current)

    expect(workspace.workspaceFor).toBeNull()
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(console.error).toHaveBeenCalledWith(
      '[videos] Failed to check out the branch of a pull request:',
      `acme/shop#${PULL_REQUEST_NUMBER}`,
      'Worktree failed'
    )
    expect(describeUnreadBranch(BRIEF, workspace)).toBe(
      `Soporti could not read the branch of pull request #${PULL_REQUEST_NUMBER}, so it read acme/shop as it is on its default branch.`
    )
  })
})

describe('reading files in a workspace', () => {
  it('reads the checked out branch of the repo it holds and the default branch of the others', async () => {
    const workspaceFor = repo => (repo === 'acme/shop' ? WORKTREE : null)

    filterExistingFilesAt.mockResolvedValue(['src/a.ts'])
    filterExistingFiles.mockResolvedValue(['src/b.ts'])
    readBinaryFileAt.mockResolvedValue(Buffer.from('branch'))
    readBinaryFile.mockResolvedValue(Buffer.from('main'))

    expect(await filterExistingFilesIn(workspaceFor, 'acme/shop', ['src/a.ts'])).toEqual(['src/a.ts'])
    expect(await filterExistingFilesIn(workspaceFor, 'acme/ui', ['src/b.ts'])).toEqual(['src/b.ts'])
    expect(String(await readBinaryFileIn(workspaceFor, 'acme/shop', 'logo.svg', { maxBytes: 10 }))).toBe('branch')
    expect(String(await readBinaryFileIn(null, 'acme/shop', 'logo.svg', { maxBytes: 10 }))).toBe('main')

    expect(filterExistingFilesAt).toHaveBeenCalledTimes(1)
    expect(filterExistingFilesAt).toHaveBeenCalledWith(WORKTREE, ['src/a.ts'])
    expect(filterExistingFiles).toHaveBeenCalledTimes(1)
    expect(filterExistingFiles).toHaveBeenCalledWith('acme/ui', ['src/b.ts'])
    expect(readBinaryFileAt).toHaveBeenCalledTimes(1)
    expect(readBinaryFileAt).toHaveBeenCalledWith(WORKTREE, 'logo.svg', { maxBytes: 10 })
    expect(readBinaryFile).toHaveBeenCalledTimes(1)
    expect(readBinaryFile).toHaveBeenCalledWith('acme/shop', 'logo.svg', { maxBytes: 10 })
  })
})

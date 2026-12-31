import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../repo-pool/index.js', () => ({ hashFiles: vi.fn() }))

const { hashFiles } = await import('../repo-pool/index.js')
const { hashOf, hashRepoFiles, pieceRepoFiles } = await import('./repo-hashes.js')

const BUTTON = { repo: 'acme/shop', path: 'src/button.tsx' }
const TABLE = { repo: 'acme/admin', path: 'src/table.tsx' }
const FONT_SOURCE = { repo: 'acme/shop', path: 'public/sans.woff2' }
const BUTTON_SHA = 'a'.repeat(64)
const FONT_SHA = 'f'.repeat(64)

describe('repo-hashes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('lists the repo files a piece is drawn from, its assets included', () => {
    const piece = {
      sources: [{ ...BUTTON, sha: BUTTON_SHA }],
      assets: [{ name: 'sans.woff2', sha256: FONT_SHA, source: FONT_SOURCE }],
    }

    expect(pieceRepoFiles(piece)).toEqual([
      { ...BUTTON, sha: BUTTON_SHA },
      { ...FONT_SOURCE, sha: FONT_SHA },
    ])
  })

  it('hashes the files of each repo once, on its default branch', async () => {
    hashFiles.mockImplementation(async (repo, paths) => new Map(paths.map(path => [path, `${repo}:${path}`])))

    const hashes = await hashRepoFiles([BUTTON, TABLE, FONT_SOURCE, BUTTON])

    expect(hashFiles).toHaveBeenCalledTimes(2)
    expect(hashFiles).toHaveBeenCalledWith(BUTTON.repo, [BUTTON.path, FONT_SOURCE.path])
    expect(hashFiles).toHaveBeenCalledWith(TABLE.repo, [TABLE.path])
    expect(hashOf(BUTTON, hashes)).toBe(`${BUTTON.repo}:${BUTTON.path}`)
    expect(hashOf({ repo: BUTTON.repo, path: 'src/gone.tsx' }, hashes)).toBeUndefined()
  })

  it('gives no hash for the files of a repo that cannot be read', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    hashFiles.mockRejectedValue(new Error('clone failed'))

    const hashes = await hashRepoFiles([BUTTON])

    expect(hashOf(BUTTON, hashes)).toBeNull()
    expect(hashOf(TABLE, hashes)).toBeNull()
    expect(consoleError).toHaveBeenCalledTimes(1)
    expect(consoleError).toHaveBeenCalledWith(
      '[videos] Failed to compare the UI pieces of a repository with its files:',
      BUTTON.repo,
      'clone failed'
    )

    consoleError.mockRestore()
  })
})

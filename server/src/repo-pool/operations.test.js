import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('./pool.js', () => ({
  pool: {
    acquire: vi.fn(),
    fetchInTurn: vi.fn((worktreePath, fetch) => fetch()),
  },
}))

vi.mock('node:fs/promises', () => ({
  readdir: vi.fn(),
  readFile: vi.fn(),
  realpath: vi.fn(async path => path),
  stat: vi.fn(),
}))

vi.mock('node:child_process', () => ({
  execFile: vi.fn(),
}))

import { pool } from './pool.js'
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import {
  getDirectoryContents,
  getFileContents,
  readBinaryFile,
  filterExistingFiles,
  hashFiles,
  searchCode,
  findFiles,
  findFilePaths,
  gitLogFile,
  gitBlame,
  getFileContentsAt,
  findFilesAt,
  gitDiffAt,
  pageLines,
} from './operations.js'
import { MAX_PAGE_CHARS, MAX_SEARCH_QUERY_CHARS } from '../constants.js'

afterEach(() => {
  realpath.mockImplementation(async path => path)
})

describe('path-based variants (worktrees)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('getFileContentsAt reads from the given checkout without touching the pool', async () => {
    readFile.mockResolvedValue('a\nb\nc')

    const result = await getFileContentsAt('/tmp/wt-pr-7', 'src/a.js')

    expect(result.content).toBe('a\nb\nc')
    expect(readFile).toHaveBeenCalledWith('/tmp/wt-pr-7/src/a.js', 'utf-8')
    expect(pool.acquire).not.toHaveBeenCalled()
  })

  it('findFilesAt searches the given checkout without touching the pool', async () => {
    execFile.mockImplementation((cmd, args, opts, cb) => cb(null, { stdout: '/tmp/wt-pr-7/CLAUDE.md\n', stderr: '' }))

    const result = await findFilesAt('/tmp/wt-pr-7', 'CLAUDE.md')

    expect(result.items).toEqual([{ path: 'CLAUDE.md', name: 'CLAUDE.md' }])
    expect(pool.acquire).not.toHaveBeenCalled()
  })

  it('still rejects path traversal and blocked paths on checkouts', async () => {
    await expect(getFileContentsAt('/tmp/wt-pr-7', '../etc/passwd')).rejects.toThrow('Path traversal')
    await expect(getFileContentsAt('/tmp/wt-pr-7', '.env')).rejects.toThrow('not allowed')
  })
})

describe('getDirectoryContents', () => {
  const release = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    pool.acquire.mockResolvedValue({ localPath: '/tmp/repos/owner--repo', release })
    stat.mockResolvedValue({ size: 1234 })
  })

  it('lists files and directories with sizes', async () => {
    readdir.mockResolvedValue([
      { name: 'src', isDirectory: () => true, isSymbolicLink: () => false },
      { name: 'index.js', isDirectory: () => false, isSymbolicLink: () => false },
    ])

    const result = await getDirectoryContents('owner/repo', '')
    expect(result).toEqual([
      { name: 'src', path: 'src', type: 'dir', size: null },
      { name: 'index.js', path: 'index.js', type: 'file', size: 1234 },
    ])
    expect(release).toHaveBeenCalled()
  })

  it('filters out .git and node_modules', async () => {
    readdir.mockResolvedValue([
      { name: '.git', isDirectory: () => true, isSymbolicLink: () => false },
      { name: 'node_modules', isDirectory: () => true, isSymbolicLink: () => false },
      { name: 'src', isDirectory: () => true, isSymbolicLink: () => false },
    ])

    const result = await getDirectoryContents('owner/repo', '')
    expect(result.map(e => e.name)).toEqual(['src'])
  })

  it('falls back to null size when stat fails', async () => {
    readdir.mockResolvedValue([{ name: 'broken.js', isDirectory: () => false, isSymbolicLink: () => false }])
    stat.mockRejectedValue(new Error('EACCES'))

    const result = await getDirectoryContents('owner/repo', '')
    expect(result[0].size).toBeNull()
  })

  it('includes subpath in entry paths', async () => {
    readdir.mockResolvedValue([{ name: 'App.jsx', isDirectory: () => false, isSymbolicLink: () => false }])

    const result = await getDirectoryContents('owner/repo', 'src/components')
    expect(result[0].path).toBe('src/components/App.jsx')
  })

  it('rejects invalid repo format', async () => {
    await expect(getDirectoryContents('invalid', '')).rejects.toThrow('Invalid repository format')
  })

  it('rejects path traversal', async () => {
    await expect(getDirectoryContents('owner/repo', '../etc')).rejects.toThrow('Path traversal')
  })

  it('releases handle on error', async () => {
    readdir.mockRejectedValue(new Error('ENOENT'))
    await expect(getDirectoryContents('owner/repo', 'nonexistent')).rejects.toThrow('ENOENT')
    expect(release).toHaveBeenCalled()
  })

  it('points to get_file_contents when the path is a file', async () => {
    readdir.mockRejectedValue(Object.assign(new Error('ENOTDIR'), { code: 'ENOTDIR' }))

    await expect(getDirectoryContents('owner/repo', 'src/a.js')).rejects.toThrow(
      '"src/a.js" is a file. Read it with get_file_contents.'
    )
  })

  it('says a missing directory does not exist without the clone path', async () => {
    realpath.mockImplementation(async path => {
      if (path.endsWith('/gone')) throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' })
      return path
    })

    const failure = await getDirectoryContents('owner/repo', 'gone').catch(err => err)

    expect(failure.message).toContain('"gone" does not exist in this repository')
    expect(failure.message).not.toContain('/tmp/repos')
  })

  it('never follows a symlink entry to report its size', async () => {
    readdir.mockResolvedValue([{ name: 'link', isDirectory: () => false, isSymbolicLink: () => true }])

    const result = await getDirectoryContents('owner/repo', '')

    expect(result[0].size).toBeNull()
    expect(stat).not.toHaveBeenCalled()
  })
})

describe('getFileContents', () => {
  const release = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    pool.acquire.mockResolvedValue({ localPath: '/tmp/repos/owner--repo', release })
  })

  it('reads small file fully without truncating', async () => {
    readFile.mockResolvedValue('line1\nline2\nline3')
    const result = await getFileContents('owner/repo', 'src/index.js')
    expect(result.path).toBe('src/index.js')
    expect(result.content).toBe('line1\nline2\nline3')
    expect(result.totalLines).toBe(3)
    expect(result.lineCount).toBe(3)
    expect(result.offset).toBe(0)
    expect(result.truncated).toBe(false)
    expect(release).toHaveBeenCalled()
  })

  it('truncates large files at default limit and surfaces nextOffset', async () => {
    const big = Array.from({ length: 2500 }, (_, i) => `line${i + 1}`).join('\n')
    readFile.mockResolvedValue(big)
    const result = await getFileContents('owner/repo', 'big.js')
    expect(result.totalLines).toBe(2500)
    expect(result.lineCount).toBe(300)
    expect(result.truncated).toBe(true)
    expect(result.nextOffset).toBe(300)
    expect(result.hint).toMatch(/2500 lines/)
  })

  it('reads a minified file a capped page at a time instead of whole', async () => {
    readFile.mockResolvedValue(`{"data":${'x'.repeat(3_000_000)}}\n`)

    const result = await getFileContents('owner/repo', 'schema.json', { limit: 50 })

    expect(result.content.length).toBeLessThanOrEqual(MAX_PAGE_CHARS)
    expect(result.content.startsWith('{"data":xxx')).toBe(true)
    expect(result.content.endsWith(' … [line cut: 3,000,009 characters]')).toBe(true)
    expect(result.cutLineChars).toBe(3_000_009)
    expect(result.lineCount).toBe(1)
    expect(result.totalLines).toBe(2)
    expect(result.nextOffset).toBe(1)
  })

  it('centers the window on centerLine using contextLines on each side', async () => {
    const file = Array.from({ length: 1000 }, (_, i) => `line${i + 1}`).join('\n')
    readFile.mockResolvedValue(file)

    const result = await getFileContents('owner/repo', 'big.js', { centerLine: 500, contextLines: 5 })

    expect(result.offset).toBe(494)
    expect(result.lineCount).toBe(11)
    expect(result.content).toBe(
      'line495\nline496\nline497\nline498\nline499\nline500\nline501\nline502\nline503\nline504\nline505'
    )
    expect(result.nextOffset).toBe(505)
  })

  it('ignores offset and limit when centerLine is given', async () => {
    const file = Array.from({ length: 1000 }, (_, i) => `line${i + 1}`).join('\n')
    readFile.mockResolvedValue(file)

    const result = await getFileContents('owner/repo', 'big.js', { offset: 900, limit: 50, centerLine: 100 })

    expect(result.offset).toBe(0)
    expect(result.lineCount).toBe(201)
  })

  it('clamps a window near the start of the file to offset 0', async () => {
    const file = Array.from({ length: 1000 }, (_, i) => `line${i + 1}`).join('\n')
    readFile.mockResolvedValue(file)

    const result = await getFileContents('owner/repo', 'big.js', { centerLine: 3, contextLines: 10 })

    expect(result.offset).toBe(0)
    expect(result.content.startsWith('line1\nline2\nline3')).toBe(true)
    expect(result.lineCount).toBe(21)
  })

  it('clamps a centerLine past the end of the file so content is still returned', async () => {
    const file = Array.from({ length: 20 }, (_, i) => `line${i + 1}`).join('\n')
    readFile.mockResolvedValue(file)

    const result = await getFileContents('owner/repo', 'small.js', { centerLine: 5000, contextLines: 5 })

    expect(result.offset).toBe(9)
    expect(result.lineCount).toBe(11)
    expect(result.content.endsWith('line20')).toBe(true)
    expect(result.truncated).toBe(false)
  })

  it('returns the whole file when the centered window is larger than it', async () => {
    readFile.mockResolvedValue('a\nb\nc')

    const result = await getFileContents('owner/repo', 'tiny.js', { centerLine: 2 })

    expect(result.offset).toBe(0)
    expect(result.content).toBe('a\nb\nc')
    expect(result.truncated).toBe(false)
  })

  it('caps contextLines so a centered window never exceeds the max file lines', async () => {
    const file = Array.from({ length: 20_000 }, (_, i) => `line${i + 1}`).join('\n')
    readFile.mockResolvedValue(file)

    const result = await getFileContents('owner/repo', 'huge.js', { centerLine: 10_000, contextLines: 9000 })

    expect(result.lineCount).toBe(5000)
  })

  it('respects offset and limit', async () => {
    const file = Array.from({ length: 10 }, (_, i) => `line${i + 1}`).join('\n')
    readFile.mockResolvedValue(file)
    const result = await getFileContents('owner/repo', 'a.js', { offset: 3, limit: 4 })
    expect(result.content).toBe('line4\nline5\nline6\nline7')
    expect(result.offset).toBe(3)
    expect(result.lineCount).toBe(4)
    expect(result.truncated).toBe(true)
    expect(result.nextOffset).toBe(7)
  })

  it('throws when path is empty', async () => {
    await expect(getFileContents('owner/repo', '')).rejects.toThrow('file path is required')
  })

  it('rejects blocked paths', async () => {
    await expect(getFileContents('owner/repo', '.env')).rejects.toThrow('not allowed')
  })

  it('releases handle on error', async () => {
    readFile.mockRejectedValue(new Error('ENOENT'))
    await expect(getFileContents('owner/repo', 'missing.txt')).rejects.toThrow('ENOENT')
    expect(release).toHaveBeenCalled()
  })

  it('reads from offset when centerLine is 0', async () => {
    readFile.mockResolvedValue(Array.from({ length: 10 }, (_, i) => `line${i + 1}`).join('\n'))

    const result = await getFileContents('owner/repo', 'a.js', { centerLine: 0, offset: 3, limit: 2 })

    expect(result.content).toBe('line4\nline5')
  })

  it.each([
    { limit: 0, lines: 10 },
    { limit: 3, lines: 3 },
  ])('reads $lines lines when limit is $limit', async ({ limit, lines }) => {
    readFile.mockResolvedValue(Array.from({ length: 10 }, (_, i) => `line${i + 1}`).join('\n'))

    const result = await getFileContents('owner/repo', 'a.js', { centerLine: 0, offset: 0, limit })

    expect(result.content.split('\n')).toHaveLength(lines)
  })

  it.each([
    {
      kind: 'a directory',
      readCode: 'EISDIR',
      realpathCode: null,
      message: '"src" is a directory. List it with get_directory_contents.',
    },
    {
      kind: 'a missing path',
      readCode: null,
      realpathCode: 'ENOENT',
      message: '"src" does not exist in this repository',
    },
    {
      kind: 'a path under a file',
      readCode: null,
      realpathCode: 'ENOTDIR',
      message: '"src" does not exist in this repository',
    },
  ])('explains reading $kind without the clone path', async ({ readCode, realpathCode, message }) => {
    const fsFailure = code => Object.assign(new Error(`${code}: /tmp/repos/owner--repo/src`), { code })
    if (readCode) readFile.mockRejectedValueOnce(fsFailure(readCode))
    if (realpathCode) {
      realpath.mockImplementation(async path => {
        if (path.endsWith('/src')) throw fsFailure(realpathCode)
        return path
      })
    }

    const failure = await getFileContents('owner/repo', 'src').catch(err => err)

    expect(failure.message).toContain(message)
    expect(failure.message).not.toContain('/tmp/repos')
  })
})

describe('searchCode', () => {
  const release = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    pool.acquire.mockResolvedValue({ localPath: '/tmp/repos/owner--repo', release })
  })

  it('returns matches with line numbers and snippets', async () => {
    execFile.mockImplementation((cmd, args, opts, cb) => {
      cb(null, {
        stdout:
          '/tmp/repos/owner--repo/src/auth.js:12:function authenticate(user) {\n' +
          '/tmp/repos/owner--repo/src/auth.js:45:  authenticate(req.user)\n' +
          '/tmp/repos/owner--repo/src/login.js:7:import { authenticate } from "./auth"\n',
        stderr: '',
      })
    })

    const result = await searchCode('owner/repo', 'authenticate')
    expect(result.totalCount).toBe(3)
    expect(result.items).toEqual([
      { path: 'src/auth.js', line: 12, snippet: 'function authenticate(user) {' },
      { path: 'src/auth.js', line: 45, snippet: 'authenticate(req.user)' },
      { path: 'src/login.js', line: 7, snippet: 'import { authenticate } from "./auth"' },
    ])
    expect(result.truncated).toBe(false)
    expect(release).toHaveBeenCalled()
  })

  it('passes -F by default and -E with regex=true, plus -i and --include', async () => {
    let capturedArgs
    execFile.mockImplementation((cmd, args, opts, cb) => {
      capturedArgs = args
      cb(null, { stdout: '', stderr: '' })
    })

    await searchCode('owner/repo', 'foo')
    expect(capturedArgs).toContain('-F')
    expect(capturedArgs).not.toContain('-i')
    expect(capturedArgs).not.toContain('-E')

    await searchCode('owner/repo', 'foo', { regex: true, caseInsensitive: true, pathGlob: '*.js' })
    expect(capturedArgs).toContain('-E')
    expect(capturedArgs).toContain('-i')
    expect(capturedArgs).toContain('--include=*.js')
  })

  it('orders --include ahead of the .env excludes so the path glob still filters', async () => {
    let capturedArgs
    execFile.mockImplementation((cmd, args, opts, cb) => {
      capturedArgs = args
      cb(null, { stdout: '', stderr: '' })
    })

    await searchCode('owner/repo', 'foo', { pathGlob: '*.py' })

    const includeIndex = capturedArgs.indexOf('--include=*.py')
    const firstExcludeIndex = capturedArgs.findIndex(arg => arg.startsWith('--exclude='))
    expect(includeIndex).toBeGreaterThan(-1)
    expect(firstExcludeIndex).toBeGreaterThan(-1)
    expect(includeIndex).toBeLessThan(firstExcludeIndex)
  })

  it('caps results to maxResults and signals truncation', async () => {
    const matches = Array.from({ length: 20 }, (_, i) => `/tmp/repos/owner--repo/src/f${i}.js:1:hit`).join('\n')
    execFile.mockImplementation((cmd, args, opts, cb) => cb(null, { stdout: matches, stderr: '' }))

    const result = await searchCode('owner/repo', 'hit', { maxResults: 5 })
    expect(result.items).toHaveLength(5)
    expect(result.truncated).toBe(true)
    expect(result.totalCount).toBe(20)
  })

  it('never returns more than the hard cap even when asked for more', async () => {
    const matches = Array.from({ length: 200 }, (_, i) => `/tmp/repos/owner--repo/src/f${i}.js:1:hit`).join('\n')
    execFile.mockImplementation((cmd, args, opts, cb) => cb(null, { stdout: matches, stderr: '' }))

    const result = await searchCode('owner/repo', 'hit', { maxResults: 500 })

    expect(result.items).toHaveLength(100)
  })

  it('returns empty results when grep finds no matches', async () => {
    const error = new Error('no matches')
    error.code = 1
    execFile.mockImplementation((cmd, args, opts, cb) => cb(error, { stdout: '', stderr: '' }))

    const result = await searchCode('owner/repo', 'nonexistent')
    expect(result.totalCount).toBe(0)
    expect(result.items).toEqual([])
  })

  it('throws on empty query', async () => {
    await expect(searchCode('owner/repo', '')).rejects.toThrow('search query is required')
    await expect(searchCode('owner/repo', '   ')).rejects.toThrow('search query is required')
  })

  it('passes a query of exactly the limit to grep whole', async () => {
    const query = `(a|${'b'.repeat(MAX_SEARCH_QUERY_CHARS - 4)})`
    let capturedArgs
    execFile.mockImplementation((cmd, args, opts, cb) => {
      capturedArgs = args
      cb(null, { stdout: '', stderr: '' })
    })

    await searchCode('owner/repo', query, { regex: true })

    expect(query).toHaveLength(MAX_SEARCH_QUERY_CHARS)
    expect(capturedArgs[capturedArgs.indexOf('-e') + 1]).toBe(query)
  })

  it('refuses a query over the limit instead of cutting it, without running grep', async () => {
    const query = `(a|${'b'.repeat(MAX_SEARCH_QUERY_CHARS - 3)})`

    await expect(searchCode('owner/repo', `  ${query}  `, { regex: true })).rejects.toThrow(
      `The search query is ${query.length} characters long; the limit is ${MAX_SEARCH_QUERY_CHARS}. Search for a shorter distinctive part, or split it into several searches.`
    )
    expect(execFile).not.toHaveBeenCalled()
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('releases handle on error', async () => {
    const error = new Error('grep failed')
    error.code = 2
    execFile.mockImplementation((cmd, args, opts, cb) => cb(error, { stdout: '', stderr: '' }))

    await expect(searchCode('owner/repo', 'test')).rejects.toThrow('The code search failed.')
    expect(release).toHaveBeenCalled()
  })

  it.each([
    { pathGlob: '', root: '/tmp/repos/owner--repo', include: null },
    { pathGlob: '*.py', root: '/tmp/repos/owner--repo', include: '--include=*.py' },
    { pathGlob: 'apps/**/*.py', root: '/tmp/repos/owner--repo/apps', include: '--include=*.py' },
    { pathGlob: './apps/orders/*.py', root: '/tmp/repos/owner--repo/apps/orders', include: '--include=*.py' },
    { pathGlob: 'apps/', root: '/tmp/repos/owner--repo/apps', include: null },
    { pathGlob: 'apps/**', root: '/tmp/repos/owner--repo/apps', include: null },
    { pathGlob: 'apps/{orders,api}/**/*.py', root: '/tmp/repos/owner--repo/apps', include: '--include=*.py' },
    { pathGlob: '{src,lib}/*.js', root: '/tmp/repos/owner--repo', include: '--include=*.js' },
    { pathGlob: '*/models.py', root: '/tmp/repos/owner--repo', include: '--include=models.py' },
    { pathGlob: 'src/api/handler.js', root: '/tmp/repos/owner--repo/src/api/handler.js', include: null },
  ])('searches $pathGlob from $root', async ({ pathGlob, root, include }) => {
    let capturedArgs
    execFile.mockImplementation((cmd, args, opts, cb) => {
      capturedArgs = args
      cb(null, { stdout: '/tmp/repos/owner--repo/apps/orders/m.py:3:def x():', stderr: '' })
    })

    const result = await searchCode('owner/repo', 'def', { pathGlob })

    expect(capturedArgs.at(-1)).toBe(root)
    expect(capturedArgs.find(arg => arg.startsWith('--include=')) ?? null).toBe(include)
    expect(result.items[0].path).toBe('apps/orders/m.py')
  })

  it.each([
    { pathGlob: 'src/{api,lib}.js', root: '/tmp/repos/owner--repo/src', includes: ['api.js', 'lib.js'] },
    { pathGlob: 'src/**/*.{js,ts}', root: '/tmp/repos/owner--repo/src', includes: ['*.js', '*.ts'] },
    { pathGlob: '*.{py}', root: '/tmp/repos/owner--repo', includes: ['*.py'] },
    { pathGlob: 'src/*.js', root: '/tmp/repos/owner--repo/src', includes: ['*.js'] },
  ])('gives grep one include per brace option of $pathGlob', async ({ pathGlob, root, includes }) => {
    let capturedArgs
    execFile.mockImplementation((cmd, args, opts, cb) => {
      capturedArgs = args
      cb(null, { stdout: '', stderr: '' })
    })

    await searchCode('owner/repo', 'def', { pathGlob })

    expect(capturedArgs.at(-1)).toBe(root)
    expect(capturedArgs.filter(arg => arg.startsWith('--include='))).toEqual(includes.map(name => `--include=${name}`))
  })

  it.each([
    { pathGlob: '../other/*.py', message: 'Path traversal' },
    { pathGlob: '.git/**', message: 'Access to ".git" is not allowed' },
    { pathGlob: 'docs/*.md', message: '"docs" points outside the repository' },
  ])('refuses to search $pathGlob', async ({ pathGlob, message }) => {
    realpath.mockImplementation(async path => (path.endsWith('/docs') ? '/etc' : path))

    await expect(searchCode('owner/repo', 'x', { pathGlob })).rejects.toThrow(message)
    expect(execFile).not.toHaveBeenCalled()
  })

  it.each([
    { regex: true, stderr: 'grep: Unmatched ( or \\(', detail: 'grep: Unmatched ( or \\(', hint: true },
    {
      regex: false,
      stderr: 'grep: /tmp/repos/owner--repo/apps/x.py: Permission denied',
      detail: 'grep: apps/x.py: Permission denied',
      hint: false,
    },
  ])('explains a failed search without the clone path (regex: $regex)', async ({ regex, stderr, detail, hint }) => {
    const error = Object.assign(new Error('Command failed: grep -r /tmp/repos/owner--repo'), {
      code: 2,
      stdout: '',
      stderr: `${stderr}\n`,
    })
    execFile.mockImplementation((cmd, args, opts, cb) => cb(error))

    const failure = await searchCode('owner/repo', 'transition(', { regex }).catch(err => err)

    expect(failure.message).toContain(`The code search failed: ${detail}.`)
    expect(failure.message).not.toContain('/tmp/repos')
    expect(failure.message.includes('Escape regex metacharacters')).toBe(hint)
  })

  it.each([
    { kind: 'an unreadable file', error: { code: 2 } },
    { kind: 'the output limit', error: { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' } },
    { kind: 'the timeout', error: { code: null, killed: true } },
  ])('returns the matches found before $kind stopped grep, marked truncated', async ({ error }) => {
    const failure = Object.assign(new Error('grep stopped'), error, {
      stdout: '/tmp/repos/owner--repo/src/a.js:1:hit\n',
      stderr: '',
    })
    execFile.mockImplementation((cmd, args, opts, cb) => cb(failure))

    const result = await searchCode('owner/repo', 'hit')

    expect(result.items).toEqual([{ path: 'src/a.js', line: 1, snippet: 'hit' }])
    expect(result.truncated).toBe(true)
  })

  it('tells the agent to narrow a search that timed out with no matches', async () => {
    const failure = Object.assign(new Error('Command failed'), { code: null, killed: true, stdout: '', stderr: '' })
    execFile.mockImplementation((cmd, args, opts, cb) => cb(failure))

    await expect(searchCode('owner/repo', 'hit')).rejects.toThrow('The code search timed out')
  })
})

describe('findFiles', () => {
  const release = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    pool.acquire.mockResolvedValue({ localPath: '/tmp/repos/owner--repo', release })
  })

  it('returns matched files with relative paths', async () => {
    execFile.mockImplementation((cmd, args, opts, cb) => {
      cb(null, {
        stdout: '/tmp/repos/owner--repo/src/auth.js\n' + '/tmp/repos/owner--repo/server/auth/index.js\n',
        stderr: '',
      })
    })

    const result = await findFiles('owner/repo', 'auth.js')
    expect(result.items).toEqual([
      { path: 'src/auth.js', name: 'auth.js' },
      { path: 'server/auth/index.js', name: 'index.js' },
    ])
    expect(result.totalCount).toBe(2)
    expect(release).toHaveBeenCalled()
  })

  it('uses -iname for basename patterns', async () => {
    let capturedArgs
    execFile.mockImplementation((cmd, args, opts, cb) => {
      capturedArgs = args
      cb(null, { stdout: '', stderr: '' })
    })

    await findFiles('owner/repo', 'auth.js')
    const inameIdx = capturedArgs.indexOf('-iname')
    expect(inameIdx).toBeGreaterThan(-1)
    expect(capturedArgs[inameIdx + 1]).toBe('auth.js')
    expect(capturedArgs.some(a => a === '*auth.js*')).toBe(false)
  })

  it('uses -path for patterns containing slash', async () => {
    let capturedArgs
    execFile.mockImplementation((cmd, args, opts, cb) => {
      capturedArgs = args
      cb(null, { stdout: '', stderr: '' })
    })

    await findFiles('owner/repo', 'src/components/*.jsx')
    expect(capturedArgs).toContain('-path')
    expect(capturedArgs.some(a => a.includes('src/components/*.jsx'))).toBe(true)
  })

  it('returns empty results when find finds no matches', async () => {
    const error = new Error('no matches')
    error.code = 1
    execFile.mockImplementation((cmd, args, opts, cb) => cb(error, { stdout: '', stderr: '' }))

    const result = await findFiles('owner/repo', 'nonexistent.js')
    expect(result.totalCount).toBe(0)
    expect(result.items).toEqual([])
  })

  it('propagates a failed search for internal callers that must distinguish errors from absent rules', async () => {
    const error = Object.assign(new Error('Permission denied'), { code: 1 })
    execFile.mockImplementation((cmd, args, opts, cb) => cb(error, { stdout: '', stderr: '' }))

    await expect(findFilePaths('owner/repo', 'AGENTS.md')).rejects.toBe(error)
  })

  it('throws on empty pattern', async () => {
    await expect(findFiles('owner/repo', '')).rejects.toThrow('pattern is required')
  })

  it('caps results to maxResults', async () => {
    const matches = Array.from({ length: 10 }, (_, i) => `/tmp/repos/owner--repo/f${i}.js`).join('\n')
    execFile.mockImplementation((cmd, args, opts, cb) => cb(null, { stdout: matches, stderr: '' }))

    const result = await findFiles('owner/repo', '*.js', { maxResults: 3 })
    expect(result.items).toHaveLength(3)
    expect(result.totalCount).toBe(10)
    expect(result.truncated).toBe(true)
  })

  it('returns all matching paths for internal filtering while keeping the tool result bounded', async () => {
    const paths = Array.from({ length: 260 }, (_, index) => `folder-${index}/AGENTS.md`)
    paths.push('AGENTS.md')
    const stdout = paths.map(path => `/tmp/repos/owner--repo/${path}`).join('\n')
    execFile.mockImplementation((_cmd, _args, _options, callback) => callback(null, { stdout, stderr: '' }))

    const matches = await findFilePaths('owner/repo', 'AGENTS.md')
    const page = await findFiles('owner/repo', 'AGENTS.md', { maxResults: 400 })

    expect(matches).toEqual(paths)
    expect(page.items).toHaveLength(200)
    expect(page.totalCount).toBe(261)
    expect(page.truncated).toBe(true)
  })

  it('caps results at the default when maxResults is not given', async () => {
    const matches = Array.from({ length: 80 }, (_, i) => `/tmp/repos/owner--repo/f${i}.js`).join('\n')
    execFile.mockImplementation((cmd, args, opts, cb) => cb(null, { stdout: matches, stderr: '' }))

    const result = await findFiles('owner/repo', '*.js')

    expect(result.items).toHaveLength(50)
    expect(result.totalCount).toBe(80)
    expect(result.truncated).toBe(true)
  })
})

describe('gitLogFile', () => {
  const release = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    pool.acquire.mockResolvedValue({ localPath: '/tmp/repos/owner--repo', release })
  })

  it('returns parsed commits for a file', async () => {
    execFile.mockImplementation((cmd, args, opts, cb) => {
      cb(null, {
        stdout:
          'abc123\tAlice\talice@example.com\t2024-05-01T12:00:00Z\tFix auth bug\n' +
          'def456\tBob\tbob@example.com\t2024-04-20T08:30:00Z\tRefactor login\n',
        stderr: '',
      })
    })

    const result = await gitLogFile('owner/repo', 'src/auth.js')
    expect(result.path).toBe('src/auth.js')
    expect(result.count).toBe(2)
    expect(result.commits[0]).toEqual({
      hash: 'abc123',
      author: 'Alice',
      email: 'alice@example.com',
      date: '2024-05-01T12:00:00Z',
      subject: 'Fix auth bug',
    })
  })

  it('respects custom limit', async () => {
    let capturedArgs
    execFile.mockImplementation((cmd, args, opts, cb) => {
      capturedArgs = args
      cb(null, { stdout: '', stderr: '' })
    })

    await gitLogFile('owner/repo', 'src/auth.js', { limit: 5 })
    expect(capturedArgs).toContain('--max-count=5')
  })

  it('throws on empty path', async () => {
    await expect(gitLogFile('owner/repo', '')).rejects.toThrow('file path is required')
  })

  it('rejects blocked paths', async () => {
    await expect(gitLogFile('owner/repo', '.env')).rejects.toThrow('not allowed')
  })

  it('releases handle on error', async () => {
    execFile.mockImplementation((cmd, args, opts, cb) => cb(new Error('boom'), { stdout: '', stderr: '' }))
    await expect(gitLogFile('owner/repo', 'src/auth.js')).rejects.toThrow('git log failed')
    expect(release).toHaveBeenCalled()
  })
})

describe('gitBlame', () => {
  const release = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    pool.acquire.mockResolvedValue({ localPath: '/tmp/repos/owner--repo', release })
  })

  it('parses --line-porcelain output into structured lines', async () => {
    const ts = 1714564800
    const stdout =
      `abcdef1234567890abcdef1234567890abcdef12 10 10 1\n` +
      `author Alice\n` +
      `author-mail <alice@example.com>\n` +
      `author-time ${ts}\n` +
      `author-tz +0000\n` +
      `summary Fix auth bug\n` +
      `filename src/auth.js\n` +
      `\tfunction authenticate(user) {\n` +
      `1234567890abcdef1234567890abcdef12345678 11 11 1\n` +
      `author Bob\n` +
      `author-mail <bob@example.com>\n` +
      `author-time ${ts}\n` +
      `author-tz +0000\n` +
      `summary Refactor\n` +
      `filename src/auth.js\n` +
      `\t  return user\n`
    execFile.mockImplementation((cmd, args, opts, cb) => cb(null, { stdout, stderr: '' }))

    const result = await gitBlame('owner/repo', 'src/auth.js', { startLine: 10, endLine: 11 })
    expect(result.path).toBe('src/auth.js')
    expect(result.startLine).toBe(10)
    expect(result.endLine).toBe(11)
    expect(result.lines).toHaveLength(2)
    expect(result.lines[0]).toMatchObject({
      hash: 'abcdef1234567890abcdef1234567890abcdef12',
      line: 10,
      author: 'Alice',
      summary: 'Fix auth bug',
      content: 'function authenticate(user) {',
    })
    expect(result.lines[0].date).toMatch(/^2024-/)
    expect(result.lines[1].author).toBe('Bob')
  })

  it('caps the range to MAX_BLAME_LINES (500)', async () => {
    let capturedArgs
    execFile.mockImplementation((cmd, args, opts, cb) => {
      capturedArgs = args
      cb(null, { stdout: '', stderr: '' })
    })

    await gitBlame('owner/repo', 'big.js', { startLine: 1, endLine: 5000 })
    const lArg = capturedArgs[capturedArgs.indexOf('-L') + 1]
    expect(lArg).toBe('1,500')
  })

  it('uses startLine when endLine is missing', async () => {
    let capturedArgs
    execFile.mockImplementation((cmd, args, opts, cb) => {
      capturedArgs = args
      cb(null, { stdout: '', stderr: '' })
    })

    await gitBlame('owner/repo', 'a.js', { startLine: 50 })
    const lArg = capturedArgs[capturedArgs.indexOf('-L') + 1]
    expect(lArg).toBe('50,549')
  })

  it('throws on empty path', async () => {
    await expect(gitBlame('owner/repo', '')).rejects.toThrow('file path is required')
  })

  it('releases handle on error', async () => {
    execFile.mockImplementation((cmd, args, opts, cb) => cb(new Error('boom'), { stdout: '', stderr: '' }))
    await expect(gitBlame('owner/repo', 'a.js')).rejects.toThrow('git blame failed')
    expect(release).toHaveBeenCalled()
  })
})

describe('pageLines', () => {
  it('returns the requested window and how to read the rest', () => {
    const page = pageLines(['a', 'b', 'c', 'd'], { offset: 1, limit: 2 }, 'Diff')

    expect(page).toEqual({
      content: 'b\nc',
      offset: 1,
      lineCount: 2,
      totalLines: 4,
      truncated: true,
      nextOffset: 3,
      hint: 'Diff has 4 lines; 2 returned starting at line 2. Call again with offset=3 to read more.',
    })
  })

  it('leaves out the paging hint on the last page', () => {
    const page = pageLines(['a', 'b'], { offset: 0, limit: 10 }, 'Diff')

    expect(page).toEqual({ content: 'a\nb', offset: 0, lineCount: 2, totalLines: 2, truncated: false })
  })

  it('stops a page before the line that would take it past the character cap, and says so', () => {
    const line = 'x'.repeat(MAX_PAGE_CHARS / 4)
    const lines = Array.from({ length: 10 }, () => line)

    const page = pageLines(lines, { offset: 0, limit: 10 }, 'Diff')

    expect(page.lineCount).toBe(3)
    expect(page.content).toBe([line, line, line].join('\n'))
    expect(page.truncated).toBe(true)
    expect(page.nextOffset).toBe(3)
    expect(page.hint).toBe(
      'Diff has 10 lines; 3 returned starting at line 1, the most that fit in 100,000 characters. Call again with offset=3 to read more.'
    )
  })

  it('returns a line longer than the cap cut and marked, counted as read, so the next page moves past it', () => {
    const lines = ['{', `"schema":${'x'.repeat(4_500_000)}`, '}']

    const page = pageLines(lines, { offset: 1, limit: 50 }, 'File')

    expect(page.content.length).toBeLessThanOrEqual(MAX_PAGE_CHARS)
    expect(page.content.startsWith('"schema":xxx')).toBe(true)
    expect(page.content.endsWith(' … [line cut: 4,500,009 characters]')).toBe(true)
    expect(page.lineCount).toBe(1)
    expect(page.nextOffset).toBe(2)
    expect(page.hint).toBe(
      'Line 2 is 4,500,009 characters long, more than the 100,000 a page holds: only its beginning is returned, up to the "[line cut]" marker, and the rest of that line cannot be read. Call again with offset=2 to read more.'
    )
  })

  it('explains a cut line on the last page too', () => {
    const page = pageLines(['x'.repeat(MAX_PAGE_CHARS * 2)], { offset: 0, limit: 5 }, 'Diff')

    expect(page.truncated).toBe(false)
    expect(page.cutLineChars).toBe(MAX_PAGE_CHARS * 2)
    expect(page.nextOffset).toBeUndefined()
    expect(page.hint).toMatch(/^Line 1 is 200,000 characters long.*cannot be read\.$/)
  })
})

describe('gitDiffAt', () => {
  const BASE_SHA = 'abc1234def5678'

  beforeEach(() => vi.clearAllMocks())

  function stubGit({ hasBase = true, fetchFails = false, diffFails = false, diff = '@@ -1 +1 @@\n-a\n+b' } = {}) {
    execFile.mockImplementation((cmd, args, opts, cb) => {
      const subcommand = args[2]
      if (subcommand === 'cat-file') return cb(hasBase ? null : new Error('missing'), { stdout: '', stderr: '' })
      if (subcommand === 'fetch') return cb(fetchFails ? new Error('denied') : null, { stdout: '', stderr: '' })
      return cb(diffFails ? new Error('bad revision') : null, { stdout: diff, stderr: '' })
    })
  }

  function gitCalls() {
    return execFile.mock.calls.map(([cmd, args]) => [cmd, ...args].join(' '))
  }

  it('diffs one file of the checkout HEAD against the base commit', async () => {
    stubGit()

    const diff = await gitDiffAt('/tmp/wt-pr-7', 'package-lock.json', { baseSha: BASE_SHA })

    expect(diff).toBe('@@ -1 +1 @@\n-a\n+b')
    expect(gitCalls()).toEqual([
      `git -C /tmp/wt-pr-7 cat-file -e ${BASE_SHA}^{commit}`,
      `git -C /tmp/wt-pr-7 diff ${BASE_SHA} HEAD -- package-lock.json`,
    ])
    expect(pool.acquire).not.toHaveBeenCalled()
  })

  it('fetches the base commit first, in the turn of its clone, when the shallow checkout does not have it', async () => {
    stubGit({ hasBase: false })

    await gitDiffAt('/tmp/wt-pr-7', 'yarn.lock', { baseSha: BASE_SHA })

    expect(pool.fetchInTurn).toHaveBeenCalledTimes(1)
    expect(pool.fetchInTurn).toHaveBeenCalledWith('/tmp/wt-pr-7', expect.any(Function))
    expect(gitCalls()).toEqual([
      `git -C /tmp/wt-pr-7 cat-file -e ${BASE_SHA}^{commit}`,
      `git -C /tmp/wt-pr-7 cat-file -e ${BASE_SHA}^{commit}`,
      `git -C /tmp/wt-pr-7 fetch --depth 1 origin ${BASE_SHA}`,
      `git -C /tmp/wt-pr-7 diff ${BASE_SHA} HEAD -- yarn.lock`,
    ])
  })

  it('fetches a missing base commit once when several diffs of one worktree wait for the same turn', async () => {
    let hasFetched = false
    let turn = Promise.resolve()
    execFile.mockImplementation((cmd, args, opts, cb) => {
      const subcommand = args[2]
      if (subcommand === 'cat-file') return cb(hasFetched ? null : new Error('missing'), { stdout: '', stderr: '' })
      if (subcommand === 'fetch') hasFetched = true
      return cb(null, { stdout: subcommand === 'diff' ? `diff of ${args.at(-1)}` : '', stderr: '' })
    })
    pool.fetchInTurn.mockImplementation((worktreePath, fetch) => {
      const current = turn.then(fetch)
      turn = current.catch(() => {})
      return current
    })

    const diffs = await Promise.all([
      gitDiffAt('/tmp/wt-pr-7', 'a.js', { baseSha: BASE_SHA }),
      gitDiffAt('/tmp/wt-pr-7', 'b.js', { baseSha: BASE_SHA }),
    ])

    expect(diffs).toEqual(['diff of a.js', 'diff of b.js'])
    expect(gitCalls().filter(call => call.includes(' fetch '))).toEqual([
      `git -C /tmp/wt-pr-7 fetch --depth 1 origin ${BASE_SHA}`,
    ])
  })

  it('fails with a clear message when the base commit cannot be fetched', async () => {
    stubGit({ hasBase: false, fetchFails: true })

    await expect(gitDiffAt('/tmp/wt-pr-7', 'yarn.lock', { baseSha: BASE_SHA })).rejects.toThrow(
      `Could not fetch the base commit ${BASE_SHA}.`
    )
  })

  it('wraps a failing git diff', async () => {
    stubGit({ diffFails: true })

    await expect(gitDiffAt('/tmp/wt-pr-7', 'yarn.lock', { baseSha: BASE_SHA })).rejects.toThrow(
      'git diff failed: bad revision'
    )
  })

  it('rejects an empty path, path traversal and a malformed base commit before running git', async () => {
    await expect(gitDiffAt('/tmp/wt-pr-7', '', { baseSha: BASE_SHA })).rejects.toThrow('file path is required')
    await expect(gitDiffAt('/tmp/wt-pr-7', '../etc/passwd', { baseSha: BASE_SHA })).rejects.toThrow('Path traversal')
    await expect(gitDiffAt('/tmp/wt-pr-7', 'a.js', { baseSha: '--output=/tmp/x' })).rejects.toThrow(
      'A base commit is required.'
    )
    await expect(gitDiffAt('/tmp/wt-pr-7', 'a.js', { baseSha: null })).rejects.toThrow('A base commit is required.')
    expect(execFile).not.toHaveBeenCalled()
  })
})

describe('readBinaryFile', () => {
  const release = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    pool.acquire.mockResolvedValue({ localPath: '/clones/acme/web', release })
  })

  it('reads the bytes of a file inside the clone and releases it', async () => {
    const bytes = Buffer.from([0x77, 0x4f, 0x46, 0x32])
    stat.mockResolvedValue({ isDirectory: () => false, size: bytes.length })
    readFile.mockResolvedValue(bytes)

    const result = await readBinaryFile('acme/web', 'public/fonts/inter.woff2', { maxBytes: 1024 })

    expect(result).toBe(bytes)
    expect(readFile).toHaveBeenCalledTimes(1)
    expect(readFile).toHaveBeenCalledWith('/clones/acme/web/public/fonts/inter.woff2')
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('refuses a file larger than the limit without reading it', async () => {
    stat.mockResolvedValue({ isDirectory: () => false, size: 4096 })

    await expect(readBinaryFile('acme/web', 'logo.png', { maxBytes: 1024 })).rejects.toThrow(
      '"logo.png" is 4096 bytes: the limit is 1024 bytes.'
    )
    expect(readFile).not.toHaveBeenCalled()
  })

  it('refuses a directory', async () => {
    stat.mockResolvedValue({ isDirectory: () => true, size: 0 })

    await expect(readBinaryFile('acme/web', 'public', { maxBytes: 1024 })).rejects.toThrow('is a directory')
  })

  it('refuses an empty path, traversal and blocked paths', async () => {
    await expect(readBinaryFile('acme/web', '', { maxBytes: 1024 })).rejects.toThrow('A file path is required.')
    await expect(readBinaryFile('acme/web', '../etc/passwd', { maxBytes: 1024 })).rejects.toThrow('Path traversal')
    await expect(readBinaryFile('acme/web', '.env', { maxBytes: 1024 })).rejects.toThrow('not allowed')
    expect(readFile).not.toHaveBeenCalled()
  })
})

describe('filterExistingFiles', () => {
  const release = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    pool.acquire.mockResolvedValue({ localPath: '/clones/acme/shop', release })
  })

  it('keeps only the paths that are files inside the clone, in order, and releases it', async () => {
    const files = new Set(['/clones/acme/shop/src/checkout/view', '/clones/acme/shop/src/checkout/styles'])
    realpath.mockImplementation(async path => {
      if (path.endsWith('/missing')) throw Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' })
      return path
    })
    stat.mockImplementation(async path => ({ isFile: () => files.has(path) }))

    const result = await filterExistingFiles('acme/shop', [
      'src/checkout/styles',
      'src/missing',
      'src/checkout',
      'src/checkout/view',
    ])

    expect(result).toEqual(['src/checkout/styles', 'src/checkout/view'])
    expect(pool.acquire).toHaveBeenCalledTimes(1)
    expect(pool.acquire).toHaveBeenCalledWith('acme/shop')
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('drops traversal, blocked paths and paths that point outside the clone', async () => {
    stat.mockResolvedValue({ isFile: () => true })
    realpath.mockImplementation(async path => (path.endsWith('/link') ? '/etc/passwd' : path))

    const result = await filterExistingFiles('acme/shop', ['../etc/passwd', '.env', 'src/link', 'src/page'])

    expect(result).toEqual(['src/page'])
  })

  it('rejects when the repository cannot be read', async () => {
    pool.acquire.mockRejectedValue(new Error('clone failed'))

    await expect(filterExistingFiles('acme/shop', ['src/page'])).rejects.toThrow('clone failed')
    expect(stat).not.toHaveBeenCalled()
  })
})

describe('hashFiles', () => {
  const release = vi.fn()
  const BUTTON_SHA256 = 'c3e2d78f3ff335724b4029f06505b511e4f8f01e258828de29849b36b40b55d0'
  const TOKENS_SHA256 = 'c51e455b41df6c017327e16001dd064b8b6733faeaa69b23d9bd79c8079237d5'

  beforeEach(() => {
    vi.clearAllMocks()
    pool.acquire.mockResolvedValue({ localPath: '/clones/acme/shop', release })
  })

  it('hashes the content of every file that exists inside the clone and releases it', async () => {
    readFile.mockImplementation(async path => {
      if (path.endsWith('/missing')) throw Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' })
      return Buffer.from(path.endsWith('/button') ? 'button' : 'tokens')
    })

    const result = await hashFiles('acme/shop', ['src/button', 'src/missing', 'src/tokens'])

    expect(result).toEqual(
      new Map([
        ['src/button', BUTTON_SHA256],
        ['src/tokens', TOKENS_SHA256],
      ])
    )
    expect(pool.acquire).toHaveBeenCalledTimes(1)
    expect(pool.acquire).toHaveBeenCalledWith('acme/shop')
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('hashes neither traversal, blocked paths nor paths that point outside the clone, and does not take them for removed', async () => {
    readFile.mockResolvedValue(Buffer.from('button'))
    realpath.mockImplementation(async path => (path.endsWith('/link') ? '/etc/passwd' : path))

    const result = await hashFiles('acme/shop', ['../etc/passwd', '.env', 'src/link', 'src/button'])

    expect(result).toEqual(
      new Map([
        ['../etc/passwd', null],
        ['.env', null],
        ['src/link', null],
        ['src/button', BUTTON_SHA256],
      ])
    )
    expect(readFile).toHaveBeenCalledTimes(1)
  })

  it('gives no hash to a file that is there but cannot be read, instead of taking it for removed', async () => {
    readFile.mockImplementation(async path => {
      if (path.endsWith('/tokens')) throw Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' })
      return Buffer.from('button')
    })

    const result = await hashFiles('acme/shop', ['src/button', 'src/tokens'])

    expect(result).toEqual(
      new Map([
        ['src/button', BUTTON_SHA256],
        ['src/tokens', null],
      ])
    )
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('rejects when the repository cannot be read', async () => {
    pool.acquire.mockRejectedValue(new Error('clone failed'))

    await expect(hashFiles('acme/shop', ['src/button'])).rejects.toThrow('clone failed')
    expect(readFile).not.toHaveBeenCalled()
  })
})

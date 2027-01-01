import { createHash } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { sanitizePath, parseRepo, BLOCKED_PATHS } from '../github/sanitize.js'
import {
  DEFAULT_CONTEXT_LINES,
  DEFAULT_FILE_LINES,
  DEFAULT_FIND_RESULTS,
  MAX_FILE_LINES,
  MAX_FIND_RESULTS,
  MAX_PAGE_CHARS,
  MAX_SEARCH_QUERY_CHARS,
  MAX_SEARCH_RESULTS,
} from '../constants.js'
import { pool } from './pool.js'
import { resolveInsideClone, toFsToolError, withoutClonePath } from './resolve-inside-clone.js'

const ABSENT_FILE_CODES = new Set(['ENOENT', 'ENOTDIR', 'EISDIR'])
const execFileAsync = promisify(execFile)

const DEFAULT_LOG_LIMIT = 20
const MAX_LOG_LIMIT = 100
const MAX_BLAME_LINES = 500
const MAX_DIFF_BYTES = 50 * 1024 * 1024
const COMMIT_SHA_RE = /^[0-9a-f]{7,40}$/i

const EXCLUDE_DIRS = ['.git', 'node_modules']
const GLOB_CHARS_RE = /[*?[{]/
const BRACE_GROUP_RE = /\{([^{}]*)\}/
const MAX_INCLUDE_CHARS = 128

function excludeDirArgs() {
  return EXCLUDE_DIRS.map(d => `--exclude-dir=${d}`)
}

function excludeEnvArgs() {
  return BLOCKED_PATHS.filter(p => p.startsWith('.env')).map(p => `--exclude=${p}`)
}

async function withClone(repoFullName, fn) {
  parseRepo(repoFullName)
  const { localPath, release } = await pool.acquire(repoFullName)
  try {
    return await fn(localPath)
  } finally {
    release()
  }
}

export function getDirectoryContents(repoFullName, path = '') {
  return withClone(repoFullName, localPath => getDirectoryContentsAt(localPath, path))
}

export async function getDirectoryContentsAt(localPath, path = '') {
  const safePath = sanitizePath(path)

  const target = await resolveInsideClone(localPath, safePath)
  const entries = await readdir(target, { withFileTypes: true }).catch(err => {
    throw toFsToolError(err, {
      localPath,
      messages: { ENOTDIR: `"${safePath}" is a file. Read it with get_file_contents.` },
    })
  })
  const visible = entries.filter(e => !EXCLUDE_DIRS.includes(e.name))

  return Promise.all(
    visible.map(async e => {
      const entryPath = safePath ? `${safePath}/${e.name}` : e.name
      const isDir = e.isDirectory()
      let size = null
      if (!isDir && !e.isSymbolicLink()) {
        try {
          const s = await stat(join(target, e.name))
          size = s.size
        } catch {
          size = null
        }
      }
      return {
        name: e.name,
        path: entryPath,
        type: isDir ? 'dir' : 'file',
        size,
      }
    })
  )
}

export function getFileContents(repoFullName, path, options = {}) {
  return withClone(repoFullName, localPath => getFileContentsAt(localPath, path, options))
}

function clampInt(value, min, max, fallback) {
  const parsed = Number.isFinite(value) ? Math.floor(value) : fallback
  return Math.min(max, Math.max(min, parsed))
}

function resolveWindow({ offset, limit, centerLine, contextLines }, totalLines) {
  if (!Number.isFinite(centerLine) || centerLine < 1) {
    return {
      offset: Math.max(0, Number.isFinite(offset) ? Math.floor(offset) : 0),
      limit: clampInt(limit || DEFAULT_FILE_LINES, 1, MAX_FILE_LINES, DEFAULT_FILE_LINES),
    }
  }

  const span = clampInt(contextLines, 0, MAX_FILE_LINES, DEFAULT_CONTEXT_LINES)
  const size = Math.min(MAX_FILE_LINES, span * 2 + 1)
  const start = Math.floor(centerLine) - 1 - span

  return { offset: Math.min(Math.max(0, start), Math.max(0, totalLines - size)), limit: size }
}

export async function getFileContentsAt(
  localPath,
  path,
  { offset = 0, limit = DEFAULT_FILE_LINES, centerLine = null, contextLines = DEFAULT_CONTEXT_LINES } = {}
) {
  const safePath = sanitizePath(path)
  if (!safePath) {
    throw new Error('A file path is required.')
  }

  const target = await resolveInsideClone(localPath, safePath)
  const raw = await readFile(target, 'utf-8').catch(err => {
    throw toFsToolError(err, {
      localPath,
      messages: { EISDIR: `"${safePath}" is a directory. List it with get_directory_contents.` },
    })
  })
  const allLines = raw.split('\n')
  const range = resolveWindow({ offset, limit, centerLine, contextLines }, allLines.length)

  return { path: safePath, ...pageLines(allLines, range, 'File') }
}

export function readBinaryFile(repoFullName, path, { maxBytes }) {
  return withClone(repoFullName, localPath => readBinaryFileAt(localPath, path, { maxBytes }))
}

export async function readBinaryFileAt(localPath, path, { maxBytes }) {
  const safePath = sanitizePath(path)
  if (!safePath) throw new Error('A file path is required.')

  const target = await resolveInsideClone(localPath, safePath)
  const info = await stat(target)
  if (info.isDirectory()) throw new Error(`"${safePath}" is a directory, not a file.`)
  if (info.size > maxBytes) {
    throw new Error(`"${safePath}" is ${info.size} bytes: the limit is ${maxBytes} bytes.`)
  }

  return readFile(target)
}

export function filterExistingFiles(repoFullName, paths) {
  return withClone(repoFullName, localPath => filterExistingFilesAt(localPath, paths))
}

async function isFileAt(localPath, path) {
  try {
    const target = await resolveInsideClone(localPath, sanitizePath(path))

    return (await stat(target)).isFile()
  } catch {
    return false
  }
}

export async function filterExistingFilesAt(localPath, paths) {
  const checks = await Promise.all(paths.map(path => isFileAt(localPath, path)))

  return paths.filter((_path, index) => checks[index])
}

export function hashFiles(repoFullName, paths) {
  return withClone(repoFullName, localPath => hashFilesAt(localPath, paths))
}

function isAbsentFile(err) {
  return ABSENT_FILE_CODES.has(err.code ?? err.cause?.code)
}

async function hashEntryAt(localPath, path) {
  try {
    const target = await resolveInsideClone(localPath, sanitizePath(path))
    const sha = createHash('sha256')
      .update(await readFile(target))
      .digest('hex')

    return [[path, sha]]
  } catch (err) {
    return isAbsentFile(err) ? [] : [[path, null]]
  }
}

export async function hashFilesAt(localPath, paths) {
  const entries = await Promise.all(paths.map(path => hashEntryAt(localPath, path)))

  return new Map(entries.flat())
}

export function pageLines(allLines, range, label) {
  const totalLines = allLines.length
  const requested = allLines.slice(range.offset, range.offset + range.limit)
  const page = fitPage(requested)
  const nextOffset = range.offset + page.lines.length
  const truncated = nextOffset < totalLines
  const hint = describePage({
    label,
    totalLines,
    start: range.offset + 1,
    page,
    nextOffset: truncated ? nextOffset : null,
  })

  return {
    content: page.lines.join('\n'),
    offset: range.offset,
    lineCount: page.lines.length,
    totalLines,
    truncated,
    ...(truncated && { nextOffset }),
    ...(page.cutLineChars !== null && { cutLineChars: page.cutLineChars }),
    ...(hint && { hint }),
  }
}

function fitPage(requested) {
  const count = countFittingLines(requested)
  if (count > 0 || requested.length === 0) {
    return { lines: requested.slice(0, count), isSizeCut: count < requested.length, cutLineChars: null }
  }

  return { lines: [cutLine(requested[0])], isSizeCut: false, cutLineChars: requested[0].length }
}

function countFittingLines(requested) {
  let chars = 0

  for (const [index, line] of requested.entries()) {
    chars += line.length + 1
    if (chars > MAX_PAGE_CHARS) return index
  }

  return requested.length
}

function cutLine(line) {
  const marker = ` … [line cut: ${formatCount(line.length)} characters]`

  return line.slice(0, MAX_PAGE_CHARS - marker.length) + marker
}

function formatCount(count) {
  return count.toLocaleString('en-US')
}

function describePage({ label, totalLines, start, page, nextOffset }) {
  const readMore = nextOffset === null ? '' : ` Call again with offset=${nextOffset} to read more.`

  if (page.cutLineChars !== null) {
    return `Line ${start} is ${formatCount(page.cutLineChars)} characters long, more than the ${formatCount(MAX_PAGE_CHARS)} a page holds: only its beginning is returned, up to the "[line cut]" marker, and the rest of that line cannot be read.${readMore}`
  }
  if (!readMore) return null

  const sizeCut = page.isSizeCut ? `, the most that fit in ${formatCount(MAX_PAGE_CHARS)} characters` : ''

  return `${label} has ${totalLines} lines; ${page.lines.length} returned starting at line ${start}${sizeCut}.${readMore}`
}

export async function gitDiffAt(localPath, path, { baseSha }) {
  const safePath = sanitizePath(path)
  if (!safePath) {
    throw new Error('A file path is required.')
  }
  if (!COMMIT_SHA_RE.test(baseSha ?? '')) {
    throw new Error('A base commit is required.')
  }

  await ensureCommit(localPath, baseSha)

  try {
    const { stdout } = await execFileAsync('git', ['-C', localPath, 'diff', baseSha, 'HEAD', '--', safePath], {
      timeout: 30_000,
      maxBuffer: MAX_DIFF_BYTES,
    })
    return stdout
  } catch (err) {
    throw new Error(`git diff failed: ${err.message}`, { cause: err })
  }
}

async function hasCommit(localPath, sha) {
  try {
    await execFileAsync('git', ['-C', localPath, 'cat-file', '-e', `${sha}^{commit}`], { timeout: 30_000 })
    return true
  } catch {
    return false
  }
}

async function fetchMissingCommit(localPath, sha) {
  if (await hasCommit(localPath, sha)) return

  await execFileAsync('git', ['-C', localPath, 'fetch', '--depth', '1', 'origin', sha], { timeout: 120_000 })
}

async function ensureCommit(localPath, sha) {
  if (await hasCommit(localPath, sha)) return

  try {
    await pool.fetchInTurn(localPath, () => fetchMissingCommit(localPath, sha))
  } catch (err) {
    throw new Error(`Could not fetch the base commit ${sha}.`, { cause: err })
  }
}

export function searchCode(repoFullName, query, options = {}) {
  return withClone(repoFullName, localPath => searchCodeAt(localPath, query, options))
}

function splitPathGlob(pathGlob) {
  const glob = String(pathGlob ?? '')

  if (!glob.includes('/')) return { root: '', include: glob }

  const segments = glob.split('/').filter(segment => segment && segment !== '.')
  const firstGlob = segments.findIndex(segment => GLOB_CHARS_RE.test(segment))

  if (firstGlob === -1) return { root: segments.join('/'), include: '' }

  const last = segments.at(-1)

  return { root: segments.slice(0, firstGlob).join('/'), include: last === '**' ? '' : last }
}

async function resolveSearchRoot(localPath, root) {
  if (!root) return localPath

  return resolveInsideClone(localPath, sanitizePath(root))
}

function expandBraceGroup(include) {
  if (!include) return []

  const group = include.match(BRACE_GROUP_RE)
  if (!group) return [include]

  return group[1].split(',').map(option => include.replace(group[0], option))
}

function buildGrepArgs(searchRoot, query, { include, caseInsensitive, regex }) {
  const args = ['-r', '-n', '-H', '-I', ...excludeDirArgs()]
  if (caseInsensitive) args.push('-i')
  args.push(regex ? '-E' : '-F')
  args.push(...expandBraceGroup(include).map(pattern => `--include=${pattern.slice(0, MAX_INCLUDE_CHARS)}`))
  args.push(...excludeEnvArgs())
  args.push('-e', query, searchRoot)
  return args
}

function toGrepToolError(err, { localPath, regex }) {
  if (err.killed) {
    return new Error('The code search timed out. Narrow it with pathGlob or a more specific query.', { cause: err })
  }

  const detail = withoutClonePath(String(err.stderr ?? '').split('\n')[0], localPath).trim()
  const hint = regex ? ' Escape regex metacharacters such as ( ) [ ] or set regex to false.' : ''

  return new Error(`The code search failed${detail ? `: ${detail}` : ''}.${hint}`, { cause: err })
}

async function runGrep(args, { localPath, regex }) {
  try {
    const { stdout } = await execFileAsync('grep', args, { timeout: 30_000, maxBuffer: 10 * 1024 * 1024 })
    return { stdout, partial: false }
  } catch (err) {
    if (err.code === 1) return { stdout: '', partial: false }
    if (err.stdout) return { stdout: err.stdout, partial: true }

    throw toGrepToolError(err, { localPath, regex })
  }
}

function parseGrepLine(line, prefix) {
  const relPart = line.startsWith(prefix) ? line.slice(prefix.length) : line
  const firstColon = relPart.indexOf(':')
  if (firstColon === -1) return null

  const path = relPart.slice(0, firstColon)
  const rest = relPart.slice(firstColon + 1)
  const secondColon = rest.indexOf(':')
  if (secondColon === -1) return null

  const lineNumber = Number.parseInt(rest.slice(0, secondColon), 10)
  if (!Number.isFinite(lineNumber)) return null

  const snippet = rest
    .slice(secondColon + 1)
    .trim()
    .slice(0, 240)
  return { path, line: lineNumber, snippet }
}

function parseSearchQuery(query) {
  const trimmed = String(query ?? '').trim()

  if (!trimmed) throw new Error('A search query is required.')
  if (trimmed.length > MAX_SEARCH_QUERY_CHARS) {
    throw new Error(
      `The search query is ${trimmed.length} characters long; the limit is ${MAX_SEARCH_QUERY_CHARS}. Search for a shorter distinctive part, or split it into several searches.`
    )
  }

  return trimmed
}

export async function searchCodeAt(
  localPath,
  query,
  { pathGlob = '', caseInsensitive = false, regex = false, maxResults = MAX_SEARCH_RESULTS } = {}
) {
  const safeQuery = parseSearchQuery(query)
  const cap = clampInt(maxResults, 1, MAX_SEARCH_RESULTS, MAX_SEARCH_RESULTS)
  const { root, include } = splitPathGlob(pathGlob)
  const searchRoot = await resolveSearchRoot(localPath, root)
  const args = buildGrepArgs(searchRoot, safeQuery, { include, caseInsensitive, regex })
  const { stdout, partial } = await runGrep(args, { localPath, regex })

  const lines = stdout.split('\n').filter(Boolean)
  const items = []
  const prefix = localPath + '/'
  for (const line of lines) {
    if (items.length >= cap) break

    const item = parseGrepLine(line, prefix)
    if (item) items.push(item)
  }

  return {
    totalCount: lines.length,
    items,
    truncated: partial || lines.length > items.length,
  }
}

export function findFiles(repoFullName, pattern, options = {}) {
  return withClone(repoFullName, localPath => findFilesAt(localPath, pattern, options))
}

export async function findFilesAt(localPath, pattern, { maxResults = DEFAULT_FIND_RESULTS } = {}) {
  const paths = await findFilePathsAt(localPath, pattern).catch(err => {
    if (err.code === 1) return []
    throw err
  })
  const cap = clampInt(maxResults, 1, MAX_FIND_RESULTS, DEFAULT_FIND_RESULTS)
  const items = paths.slice(0, cap).map(path => ({ path, name: path.split('/').pop() }))

  return { totalCount: paths.length, items, truncated: paths.length > items.length }
}

export function findFilePaths(repoFullName, pattern) {
  return withClone(repoFullName, localPath => findFilePathsAt(localPath, pattern))
}

export async function findFilePathsAt(localPath, pattern) {
  if (!pattern || pattern.trim().length === 0) {
    throw new Error('A pattern is required.')
  }

  const safePattern = pattern.trim().slice(0, 200)
  const usePathMatch = safePattern.includes('/')

  const args = [localPath, '-type', 'f']
  for (const dir of EXCLUDE_DIRS) {
    args.push('-not', '-path', `*/${dir}/*`)
  }
  for (const env of BLOCKED_PATHS.filter(p => p.startsWith('.env'))) {
    args.push('-not', '-name', env)
  }
  if (usePathMatch) {
    args.push('-path', `*${safePattern}*`)
  } else {
    args.push('-iname', safePattern)
  }

  const { stdout } = await execFileAsync('find', args, { timeout: 30_000, maxBuffer: 10 * 1024 * 1024 })
  const lines = stdout.split('\n').filter(Boolean)
  const prefix = localPath + '/'

  return lines.map(line => (line.startsWith(prefix) ? line.slice(prefix.length) : line))
}

export function gitLogFile(repoFullName, path, options = {}) {
  return withClone(repoFullName, localPath => gitLogFileAt(localPath, path, options))
}

export async function gitLogFileAt(localPath, path, { limit = DEFAULT_LOG_LIMIT } = {}) {
  const safePath = sanitizePath(path)
  if (!safePath) {
    throw new Error('A file path is required.')
  }

  const cap = Math.min(MAX_LOG_LIMIT, Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : DEFAULT_LOG_LIMIT))

  const fmt = '%H%x09%an%x09%ae%x09%aI%x09%s'
  let stdout
  try {
    const result = await execFileAsync(
      'git',
      ['-C', localPath, 'log', `--max-count=${cap}`, `--pretty=format:${fmt}`, '--', safePath],
      { timeout: 30_000, maxBuffer: 5 * 1024 * 1024 }
    )
    stdout = result.stdout
  } catch (err) {
    throw new Error(`git log failed: ${err.message}`, { cause: err })
  }

  const commits = stdout
    .split('\n')
    .filter(Boolean)
    .map(line => {
      const [hash, author, email, date, ...subjectParts] = line.split('\t')
      return { hash, author, email, date, subject: subjectParts.join('\t') }
    })

  return { path: safePath, commits, count: commits.length }
}

export function gitBlame(repoFullName, path, options = {}) {
  return withClone(repoFullName, localPath => gitBlameAt(localPath, path, options))
}

export async function gitBlameAt(localPath, path, { startLine = 1, endLine = null } = {}) {
  const safePath = sanitizePath(path)
  if (!safePath) {
    throw new Error('A file path is required.')
  }

  const start = Math.max(1, Number.isFinite(startLine) ? Math.floor(startLine) : 1)
  let end = Number.isFinite(endLine) ? Math.floor(endLine) : start + MAX_BLAME_LINES - 1
  if (end < start) end = start
  if (end - start + 1 > MAX_BLAME_LINES) end = start + MAX_BLAME_LINES - 1

  let stdout
  try {
    const result = await execFileAsync(
      'git',
      ['-C', localPath, 'blame', '-L', `${start},${end}`, '--line-porcelain', '--', safePath],
      { timeout: 30_000, maxBuffer: 10 * 1024 * 1024 }
    )
    stdout = result.stdout
  } catch (err) {
    throw new Error(`git blame failed: ${err.message}`, { cause: err })
  }

  const lines = parsePorcelainBlame(stdout)
  return { path: safePath, startLine: start, endLine: end, lines }
}

function parsePorcelainBlame(stdout) {
  const out = []
  const rows = stdout.split('\n')
  let current = null
  for (const row of rows) {
    if (!current && /^[0-9a-f]{40} \d+ \d+/.test(row)) {
      const [hash, , finalLine] = row.split(' ')
      current = { hash, line: Number.parseInt(finalLine, 10) }
      continue
    }
    if (!current) continue
    if (row.startsWith('author ')) {
      current.author = row.slice(7)
    } else if (row.startsWith('author-time ')) {
      const ts = Number.parseInt(row.slice(12), 10)
      if (Number.isFinite(ts)) current.date = new Date(ts * 1000).toISOString()
    } else if (row.startsWith('summary ')) {
      current.summary = row.slice(8)
    } else if (row.startsWith('\t')) {
      current.content = row.slice(1)
      out.push(current)
      current = null
    }
  }
  return out
}

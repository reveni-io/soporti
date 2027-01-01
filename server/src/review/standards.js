import path from 'node:path'
import { findFilePaths, findFilePathsAt, getFileContents, getFileContentsAt } from '../repo-pool/index.js'
import { getFileText } from '../github/client.js'
import { MAX_FILE_LINES } from '../constants.js'

const SCOPED_PATTERNS = ['REVIEW.md', 'CLAUDE.md', 'AGENTS.md']
const CONTEXT_PATTERN = 'CONTEXT.md'
const SCOPED_NAMES = new Set([...SCOPED_PATTERNS, CONTEXT_PATTERN].map(pattern => pattern.toLowerCase()))
const SHARED_PATTERNS = [
  'CONTRIBUTING.md',
  CONTEXT_PATTERN,
  'STYLE*.md',
  'STANDARDS.md',
  'docs/adr/*.md',
  '.claude/skills/*.md',
  '.agents/skills/*.md',
]
const STANDARDS_PATTERNS = [...SCOPED_PATTERNS, ...SHARED_PATTERNS]
const REVIEW_FILENAME = 'review.md'
const ROOT_DIRS = new Set(['.', '.claude'])
const ROOT_REVIEW_TIER = 0
const ROOT_SCOPED_TIER = 1
const NESTED_SCOPED_TIER = 2
const FIRST_SHARED_TIER = 3
const MAX_SHARED_PER_PATTERN = 20
const MAX_STANDARDS_FILES = 30
const MAX_STANDARDS_CHARS = 200_000
const MAX_STANDARDS_DOCUMENT_CHARS = 80_000
const MAX_LINKED_STANDARDS = 10
const GITHUB_BLOB_LINK_RE = /https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/blob\/([\w.-]+)\/([^\s)\]>"'`#?]+)/g
const MARKDOWN_PATH_RE = /\.md$/i

export async function loadStandards({ repoFullName, rootPath, files }, { logger = console } = {}) {
  const changedPaths = new Set(files.map(file => file.filename))
  const { found, failedSearches } = await discoverStandards(repoFullName, rootPath, logger)
  const ordered = orderStandards(found, changedDirectories(changedPaths))
  const selected = ordered.slice(0, MAX_STANDARDS_FILES)
  const deferred = ordered
    .slice(MAX_STANDARDS_FILES)
    .filter(isScoped)
    .map(docPath => ({ path: docPath, modified: changedPaths.has(docPath), content: null }))

  const read = docPath => readStandard({ repoFullName, rootPath, docPath, changedPaths }, logger)
  const documents = await Promise.all(selected.map(read))
  const sources = await addLinkedStandards([...documents, ...deferred], { repoFullName, read, logger })
  const standards = fitStandards(sources)
  if (standards.documents.length < sources.length) standards.byDirectory = indexStandards(sources)
  if (failedSearches.length) standards.failedSearches = failedSearches

  return standards
}

function isScoped(docPath) {
  return SCOPED_NAMES.has(path.posix.basename(docPath).toLowerCase())
}

function scopeOf(document) {
  const source = document.linkedFrom ?? document.path
  const dir = path.posix.dirname(source)

  return ROOT_DIRS.has(dir) || !isScoped(source) ? '.' : dir
}

function indexStandards(sources) {
  const byDirectory = new Map()
  for (const [priority, document] of sources.entries()) {
    const dir = scopeOf(document)
    if (!byDirectory.has(dir)) byDirectory.set(dir, [])
    byDirectory.get(dir).push({ priority, document })
  }

  return byDirectory
}

export function listStandardsPaths(standards) {
  if (!standards) return []

  return [...standards.documents, ...standards.notInlined].map(document => document.path)
}

export function standardsForFile({ documents, notInlined, byDirectory }, filename) {
  const directories = changedDirectories([filename])
  directories.add('.')

  if (byDirectory) {
    const matches = [...directories].flatMap(dir => byDirectory.get(dir) ?? [])
    matches.sort((a, b) => a.priority - b.priority)

    return fitStandards(matches.map(match => match.document))
  }

  const applies = document => directories.has(scopeOf(document))

  return { documents: documents.filter(applies), notInlined: notInlined.filter(applies) }
}

async function discoverStandards(repoFullName, rootPath, logger) {
  const find = pattern => (rootPath ? findFilePathsAt(rootPath, pattern) : findFilePaths(repoFullName, pattern))
  const results = await Promise.allSettled(STANDARDS_PATTERNS.map(find))

  const failures = results.filter(r => r.status === 'rejected')
  if (failures.length > 0) {
    logger.warn(
      `[review] Standards discovery incomplete for ${repoFullName} (${failures[0].reason?.message ?? 'unknown error'})`
    )
  }

  const failedSearches = SCOPED_PATTERNS.filter((_, index) => results[index].status === 'rejected')
  const found = results.flatMap((result, patternIndex) => {
    if (result.status !== 'fulfilled') return []
    const paths = isScoped(STANDARDS_PATTERNS[patternIndex])
      ? result.value
      : result.value.slice(0, MAX_SHARED_PER_PATTERN)

    return paths.map(path => ({ path, patternIndex }))
  })

  return { found, failedSearches }
}

function orderStandards(found, changedDirs) {
  const ranked = found
    .map(doc => ({ ...doc, tier: standardsTier(doc, changedDirs) }))
    .filter(doc => doc.tier !== null)
    .sort(compareStandards)

  return [...new Set(ranked.map(doc => doc.path))]
}

function standardsTier({ path: docPath, patternIndex }, changedDirs) {
  const dir = path.posix.dirname(docPath)

  if (isScoped(docPath) && !ROOT_DIRS.has(dir) && !changedDirs.has(dir)) return null
  if (patternIndex >= SCOPED_PATTERNS.length) return FIRST_SHARED_TIER + patternIndex - SCOPED_PATTERNS.length
  if (!ROOT_DIRS.has(dir)) return NESTED_SCOPED_TIER
  if (path.posix.basename(docPath).toLowerCase() === REVIEW_FILENAME) return ROOT_REVIEW_TIER

  return ROOT_SCOPED_TIER
}

function compareStandards(a, b) {
  return (
    a.tier - b.tier || closeness(b) - closeness(a) || a.patternIndex - b.patternIndex || a.path.localeCompare(b.path)
  )
}

function closeness(doc) {
  if (doc.tier !== NESTED_SCOPED_TIER) return 0

  return doc.path.split('/').length
}

function changedDirectories(changedPaths) {
  const dirs = new Set()

  for (const changedPath of changedPaths) {
    const segments = changedPath.split('/')
    for (let depth = 1; depth < segments.length; depth++) dirs.add(segments.slice(0, depth).join('/'))
  }

  return dirs
}

async function readStandard({ repoFullName, rootPath, docPath, changedPaths }, logger) {
  const modified = changedPaths.has(docPath)

  try {
    const page = rootPath
      ? await getFileContentsAt(rootPath, docPath, { limit: MAX_FILE_LINES })
      : await getFileContents(repoFullName, docPath, { limit: MAX_FILE_LINES })
    const content = page.content.slice(0, MAX_STANDARDS_DOCUMENT_CHARS)
    const isCut = content.length < page.content.length

    return {
      path: docPath,
      modified,
      content,
      truncated: page.truncated || isCut,
      nextOffset: isCut ? content.split('\n').length - 1 : page.nextOffset,
    }
  } catch (err) {
    logger.warn(`[review] Could not read the standards document ${docPath} of ${repoFullName} (${err.message})`)
    return { path: docPath, modified, content: null, truncated: false }
  }
}

async function addLinkedStandards(documents, { repoFullName, read, logger }) {
  const owner = repoOwner(repoFullName)
  const selected = new Map()
  const keysByPath = new Map()

  for (const document of documents.filter(canFollowLinks)) {
    const source = document.content === null ? await read(document.path) : document
    if (!source.content) continue

    const keys = new Set()
    for (const link of parseLinks(source, owner)) {
      if (!selected.has(link.key) && selected.size < MAX_LINKED_STANDARDS) selected.set(link.key, link)
      if (selected.has(link.key)) keys.add(link.key)
    }
    keysByPath.set(document.path, [...keys])
  }

  const entries = await Promise.all(
    [...selected].map(async ([key, link]) => [key, await readLinkedStandard(link, logger)])
  )
  const byKey = new Map(entries)

  return documents.flatMap(document => {
    const linked = (keysByPath.get(document.path) ?? [])
      .filter(key => byKey.get(key))
      .map(linkKey => ({ ...byKey.get(linkKey), linkedFrom: document.path, linkKey }))

    return [document, ...linked]
  })
}

function canFollowLinks(document) {
  return !document.modified && path.posix.basename(document.path).toLowerCase() === REVIEW_FILENAME
}

function parseLinks(document, owner) {
  return [...document.content.matchAll(GITHUB_BLOB_LINK_RE)]
    .filter(([, linkOwner, , , filePath]) => linkOwner.toLowerCase() === owner && MARKDOWN_PATH_RE.test(filePath))
    .map(([, linkOwner, repo, ref, filePath]) => ({
      repoFullName: `${linkOwner}/${repo}`,
      ref,
      filePath,
      linkedFrom: document.path,
      key: `${linkOwner}/${repo}/${ref}/${filePath}`.toLowerCase(),
    }))
}

function repoOwner(repoFullName) {
  return repoFullName.split('/')[0].toLowerCase()
}

async function readLinkedStandard({ repoFullName, ref, filePath, linkedFrom }, logger) {
  const docPath = `${repoFullName}/${filePath}`

  try {
    const text = await getFileText(repoFullName, filePath, ref)

    return {
      path: docPath,
      linkedFrom,
      modified: false,
      content: text.slice(0, MAX_STANDARDS_DOCUMENT_CHARS),
      truncated: text.length > MAX_STANDARDS_DOCUMENT_CHARS,
    }
  } catch (err) {
    logger.warn(`[review] Could not read the standards document ${docPath} linked from ${linkedFrom} (${err.message})`)
    return null
  }
}

function fitStandards(documents) {
  const inlined = []
  const notInlined = []
  const linked = new Set()
  let remaining = MAX_STANDARDS_CHARS

  for (const document of documents) {
    if (document.linkKey && linked.has(document.linkKey)) continue
    if (document.linkKey) linked.add(document.linkKey)

    if (document.content === null || document.content.length > remaining) {
      if (!document.linkedFrom) notInlined.push({ path: document.path, modified: document.modified })
      continue
    }

    inlined.push(document)
    remaining -= document.content.length
  }

  return { documents: inlined, notInlined }
}

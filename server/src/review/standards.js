import path from 'node:path'
import { findFiles, findFilesAt, getFileContents, getFileContentsAt } from '../repo-pool/index.js'
import { getFileText } from '../github/client.js'
import { MAX_FILE_LINES } from '../constants.js'

const SCOPED_PATTERNS = ['REVIEW.md', 'CLAUDE.md', 'AGENTS.md']
const SHARED_PATTERNS = [
  'CONTRIBUTING.md',
  'CONTEXT.md',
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
const MAX_FOUND_PER_PATTERN = 20
const MAX_STANDARDS_FILES = 30
const MAX_STANDARDS_CHARS = 200_000
const MAX_STANDARDS_DOCUMENT_CHARS = 80_000
const MAX_LINKED_STANDARDS = 10
const GITHUB_BLOB_LINK_RE = /https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/blob\/([\w.-]+)\/([^\s)\]>"'`#?]+)/g
const MARKDOWN_PATH_RE = /\.md$/i

export async function loadStandards({ repoFullName, rootPath, files }, { logger = console } = {}) {
  const changedPaths = new Set(files.map(file => file.filename))
  const found = await discoverStandards(repoFullName, rootPath, logger)
  const ordered = orderStandards(found, changedDirectories(changedPaths)).slice(0, MAX_STANDARDS_FILES)

  const documents = await Promise.all(
    ordered.map(docPath => readStandard({ repoFullName, rootPath, docPath, changedPaths }, logger))
  )
  const withLinked = await addLinkedStandards(documents, repoFullName, logger)

  return fitStandards(withLinked)
}

async function discoverStandards(repoFullName, rootPath, logger) {
  const find = pattern =>
    rootPath
      ? findFilesAt(rootPath, pattern, { maxResults: MAX_FOUND_PER_PATTERN })
      : findFiles(repoFullName, pattern, { maxResults: MAX_FOUND_PER_PATTERN })
  const results = await Promise.allSettled(STANDARDS_PATTERNS.map(find))

  const failures = results.filter(r => r.status === 'rejected')
  if (failures.length > 0) {
    logger.warn(
      `[review] Standards discovery incomplete for ${repoFullName} (${failures[0].reason?.message ?? 'unknown error'})`
    )
  }

  return results.flatMap((result, patternIndex) => {
    if (result.status !== 'fulfilled') return []
    return result.value.items.map(item => ({ path: item.path, patternIndex }))
  })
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

  if (patternIndex >= SCOPED_PATTERNS.length) return FIRST_SHARED_TIER + patternIndex - SCOPED_PATTERNS.length
  if (!ROOT_DIRS.has(dir)) return changedDirs.has(dir) ? NESTED_SCOPED_TIER : null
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

    return {
      path: docPath,
      modified,
      content: page.content.slice(0, MAX_STANDARDS_DOCUMENT_CHARS),
      truncated: page.truncated || page.content.length > MAX_STANDARDS_DOCUMENT_CHARS,
    }
  } catch (err) {
    logger.warn(`[review] Could not read the standards document ${docPath} of ${repoFullName} (${err.message})`)
    return { path: docPath, modified, content: null, truncated: false }
  }
}

async function addLinkedStandards(documents, repoFullName, logger) {
  const links = collectLinks(documents, repoOwner(repoFullName))
  const linked = (await Promise.all(links.map(link => readLinkedStandard(link, logger)))).filter(Boolean)

  return documents.flatMap(document => [document, ...linked.filter(doc => doc.linkedFrom === document.path)])
}

function collectLinks(documents, owner) {
  const links = documents.filter(canFollowLinks).flatMap(document => parseLinks(document, owner))
  const unique = links.filter((link, index) => links.findIndex(other => other.key === link.key) === index)

  return unique.slice(0, MAX_LINKED_STANDARDS)
}

function canFollowLinks(document) {
  if (document.content === null || document.modified) return false

  return path.posix.basename(document.path).toLowerCase() === REVIEW_FILENAME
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
  let remaining = MAX_STANDARDS_CHARS

  for (const document of documents) {
    if (document.content === null || document.content.length > remaining) {
      if (!document.linkedFrom) notInlined.push({ path: document.path, modified: document.modified })
      continue
    }

    inlined.push(document)
    remaining -= document.content.length
  }

  return { documents: inlined, notInlined }
}

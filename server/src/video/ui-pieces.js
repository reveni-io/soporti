import { normalizeSourcePath, sourceKey } from './sources.js'
import { toWords } from './private-text.js'
import { UI_PIECES_MANIFEST, UI_TOKENS_FILE, VIDEO_SOURCE_PULL_REQUEST } from '../constants.js'

const UI_PIECES_FOLDER = 'ui/'
const MAX_DRAWS_LENGTH = 200
const MAX_PIECE_SOURCES = 12
const BREAKS_RE = /[\s\p{Cc}]+/gu
const FILE_NAME_GLUE_RE = /[-_]/g
const FOLDER_RE = /^.*\//
const EXTENSION_RE = /\.[^.]*$/

export function readsUnmergedCode(brief) {
  return brief.source?.kind === VIDEO_SOURCE_PULL_REQUEST
}

export function toOneLine(text) {
  return text.replace(BREAKS_RE, ' ').trim()
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseManifest(content) {
  let manifest
  try {
    manifest = JSON.parse(content)
  } catch (error) {
    return { error: `${UI_PIECES_MANIFEST} is not valid JSON: ${error.message}.` }
  }

  if (!isPlainObject(manifest)) {
    return {
      error: `${UI_PIECES_MANIFEST} must be an object that maps every piece under ${UI_PIECES_FOLDER} to its entry.`,
    }
  }

  return { value: manifest }
}

function parseSource(file, source, repos) {
  const repo = typeof source?.repo === 'string' ? source.repo.trim() : ''
  const path = typeof source?.path === 'string' ? normalizeSourcePath(source.path) : ''

  if (!repos.includes(repo) || !path) {
    return {
      error: `"${file}" names a source that is not a file of ${repos.join(', ')}: give each one as { "repo", "path" }.`,
    }
  }

  return { value: { repo, path } }
}

function parseSources(file, sources, repos) {
  if (!Array.isArray(sources) || sources.length === 0 || sources.length > MAX_PIECE_SOURCES) {
    return { error: `"${file}" needs "sources": 1 to ${MAX_PIECE_SOURCES} repository files it is drawn from.` }
  }

  const parsed = sources.map(source => parseSource(file, source, repos))
  const failed = parsed.find(item => item.error)

  if (failed) return failed

  return { value: parsed.map(item => item.value) }
}

function parsePiece(file, entry, { files, repos }) {
  if (!file.startsWith(UI_PIECES_FOLDER) || file === UI_PIECES_MANIFEST || typeof files[file] !== 'string') {
    return { error: `${UI_PIECES_MANIFEST} declares "${file}", which is not a project file under ${UI_PIECES_FOLDER}.` }
  }

  const draws = typeof entry?.draws === 'string' ? toOneLine(entry.draws) : ''
  if (!draws || draws.length > MAX_DRAWS_LENGTH) {
    return { error: `"${file}" needs "draws": what the piece draws, in 1 to ${MAX_DRAWS_LENGTH} characters.` }
  }

  const sources = parseSources(file, entry.sources, repos)

  if (sources.error) return sources

  return { value: { file, draws, sources: sources.value } }
}

function isUiFile(path) {
  return path.startsWith(UI_PIECES_FOLDER) && path !== UI_PIECES_MANIFEST
}

export function listUiFiles(files) {
  return Object.keys(files).filter(isUiFile)
}

function findUndeclaredFiles(files, manifest) {
  return listUiFiles(files)
    .filter(path => !Object.hasOwn(manifest, path))
    .map(path => {
      return `"${path}" is under ${UI_PIECES_FOLDER} but ${UI_PIECES_MANIFEST} does not declare it: declare what it draws and its sources, or move it out of ${UI_PIECES_FOLDER}.`
    })
}

export function parseUiPieces(files, repos) {
  const content = files[UI_PIECES_MANIFEST]
  const manifest = content === undefined ? { value: {} } : parseManifest(content)

  if (manifest.error) return { pieces: [], declared: [], problems: [manifest.error] }

  const parsed = Object.entries(manifest.value).map(([file, entry]) => parsePiece(file, entry, { files, repos }))

  return {
    pieces: parsed.filter(item => item.value).map(item => item.value),
    declared: Object.keys(manifest.value).filter(isUiFile),
    problems: [
      ...parsed.filter(item => item.error).map(item => item.error),
      ...findUndeclaredFiles(files, manifest.value),
    ],
  }
}

function describeUnopenedSources(piece, readSources) {
  const unread = piece.sources.filter(source => !readSources.has(sourceKey(source)))
  if (unread.length === 0) return null

  const names = unread.map(source => `${source.repo} ${source.path}`).join(', ')

  return `"${piece.file}" is drawn from files that were never opened for this project (${names}): open them with get_file_contents, or remove them from its sources.`
}

export function findUiPieceProblems({ files, repos, readSources }) {
  const { pieces, problems } = parseUiPieces(files, repos)
  const unread = pieces.map(piece => describeUnopenedSources(piece, readSources)).filter(Boolean)

  return [...problems, ...unread]
}

function pieceName(file) {
  return file.replace(FOLDER_RE, '').replace(EXTENSION_RE, '').replace(FILE_NAME_GLUE_RE, '').toLowerCase()
}

function namesIn(content) {
  return new Set(toWords(content).map(word => word.replace(FILE_NAME_GLUE_RE, '')))
}

function withoutDependents(kept, leftOut) {
  const dependents = kept.filter(item => [...leftOut].some(name => item.names.has(name)))

  if (dependents.length === 0) return kept

  const names = dependents.map(item => pieceName(item.piece.file))

  return withoutDependents(
    kept.filter(item => !dependents.includes(item)),
    new Set([...leftOut, ...names])
  )
}

export function keepSelfContained(uiFiles, candidates) {
  const candidateFiles = new Set(candidates.map(piece => piece.file))
  const leftOut = [...new Set(uiFiles)].filter(file => !candidateFiles.has(file))
  const withNames = candidates.map(piece => ({ piece, names: namesIn(piece.content) }))
  const kept = withoutDependents(withNames, new Set(leftOut.map(pieceName))).map(item => item.piece)

  return kept.some(piece => piece.file === UI_TOKENS_FILE) ? kept : []
}

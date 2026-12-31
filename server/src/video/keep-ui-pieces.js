import { loadVideoAssets, readProjectFiles } from '../db/video-files.js'
import { getVersionVoiceover, listReadSources, listVideoRequests } from '../db/video-versions.js'
import { saveUiPieces } from '../db/video-ui-pieces.js'
import { buildPrivateText, holdsPrivateText } from './private-text.js'
import { hashOf, hashRepoFiles, pieceRepoFiles } from './repo-hashes.js'
import { sourceKey } from './sources.js'
import { keepSelfContained, listUiFiles, parseUiPieces, readsUnmergedCode } from './ui-pieces.js'
import { CSS_ASSET_URL_RE } from '../constants.js'

const JS_ASSET_RE = /R\.asset\(\s*(['"`])([^'"`]+)\1\s*\)/g
const ASSET_MENTION_RE = /R\.asset\(|assets\//
const DATA_FILE = 'data.js'
const DATA_FOLDER = 'data/'
const FILE_NAME_GLUE_RE = /[-_]/g
const ENCODED_RUN_RE = /[\p{L}\p{N}]{40,}/u
const SPACED_RUN_RE = /(?<![\p{L}\p{N}])(?:[\p{L}\p{N}][^\p{L}\p{N}\n]{1,3}){9,}[\p{L}\p{N}](?![\p{L}\p{N}])/u

function findAssetNames(content) {
  const names = new Set()
  const rest = [CSS_ASSET_URL_RE, JS_ASSET_RE].reduce((text, pattern) => {
    return text.replace(pattern, (_match, _quote, name) => {
      names.add(name)
      return ''
    })
  }, content)

  return ASSET_MENTION_RE.test(rest) ? null : names
}

function mapSteadyReads(readSources) {
  const shas = new Map()

  for (const source of readSources) {
    const key = sourceKey(source)
    const sha = source.sha ?? null
    const seen = shas.has(key) ? shas.get(key) : sha

    shas.set(key, seen === sha ? sha : null)
  }

  return shas
}

function readFromRepo(piece, read) {
  const sources = piece.sources.map(source => ({ ...source, sha: read.get(sourceKey(source)) ?? null }))

  return sources.every(source => source.sha) ? sources : null
}

function copiedFromRepo(content, assets) {
  const names = findAssetNames(content)

  if (!names) return null

  const used = [...names].sort().map(name => ({ name, ...assets[name] }))

  if (used.some(asset => !asset.source)) return null

  return used.map(({ name, mimeType, data, sha256, source }) => ({ name, mimeType, data, sha256, source }))
}

function unglue(name) {
  return name.replace(FILE_NAME_GLUE_RE, ' ')
}

function holdsPrivateNames({ piece, content, pieceAssets }, privateText) {
  const names = [piece.file, ...pieceAssets.map(asset => asset.name)].map(unglue)

  return holdsPrivateText([...names, piece.draws, content].join('\n'), privateText)
}

function looksEncoded(text) {
  return ENCODED_RUN_RE.test(text) || SPACED_RUN_RE.test(text)
}

function isOnDefaultBranch(piece, defaultBranch) {
  return pieceRepoFiles(piece).every(file => hashOf(file, defaultBranch) === file.sha)
}

function toCandidate(piece, { files, assets, read, privateText, folder }) {
  const content = files[piece.file]
  const sources = readFromRepo(piece, read)
  const pieceAssets = copiedFromRepo(content, assets)

  if (!sources || !pieceAssets || looksEncoded(`${piece.draws}\n${content}`)) return null
  if (holdsPrivateNames({ piece, content, pieceAssets }, privateText)) return null

  return { repo: sources[0].repo, folder, file: piece.file, draws: piece.draws, content, sources, assets: pieceAssets }
}

function videoData(files) {
  return Object.entries(files)
    .filter(([path]) => path === DATA_FILE || path.startsWith(DATA_FOLDER))
    .map(([, content]) => content)
    .join('\n')
}

function spokenLines(voiceover) {
  return (voiceover ?? []).map(line => line.text)
}

function collectCandidates({ video, files, assets, readSources, requests, voiceover = null }) {
  const { brief } = video
  const { pieces, declared } = parseUiPieces(files, brief.repos)
  const found = { total: pieces.length, uiFiles: [...listUiFiles(files), ...declared], candidates: [] }

  if (readsUnmergedCode(brief)) return found

  const privateText = buildPrivateText({ video, requests, spoken: spokenLines(voiceover), data: videoData(files) })
  const context = { files, assets, read: mapSteadyReads(readSources), privateText, folder: brief.path ?? '' }

  if (!privateText.isDataReadable) return found

  return { ...found, candidates: pieces.map(piece => toCandidate(piece, context)).filter(Boolean) }
}

function keepOnDefaultBranch({ uiFiles, candidates }, defaultBranch) {
  const onDefaultBranch = candidates.filter(piece => isOnDefaultBranch(piece, defaultBranch))

  return keepSelfContained(uiFiles, onDefaultBranch)
}

export function collectUiPieces({ defaultBranch, ...version }) {
  const found = collectCandidates(version)

  return { total: found.total, kept: keepOnDefaultBranch(found, defaultBranch) }
}

export async function keepUiPieces(job) {
  const [files, assets, readSources, requests, voiceover] = await Promise.all([
    readProjectFiles(job.id),
    loadVideoAssets(job.videoId),
    listReadSources(job.id),
    listVideoRequests(job.videoId),
    getVersionVoiceover(job.id),
  ])
  const found = collectCandidates({ video: job.video, files, assets, readSources, requests, voiceover })

  if (found.candidates.length === 0) return

  const kept = keepOnDefaultBranch(found, await hashRepoFiles(found.candidates.flatMap(pieceRepoFiles)))

  if (kept.length === 0) return

  await saveUiPieces(kept)
}

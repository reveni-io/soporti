import { loadVideoAssets, readProjectFiles } from '../db/video-files.js'
import { listReadSources, listVideoRequests } from '../db/video-versions.js'
import { saveUiPieces } from '../db/video-ui-pieces.js'
import { CSS_ASSET_URL_RE } from './bundle.js'
import { buildPrivateText, holdsPrivateText } from './private-text.js'
import { mapReadSources, sourceKey } from './sources.js'
import { parseUiPieces } from './ui-pieces.js'

const JS_ASSET_RE = /R\.asset\(\s*(['"`])([^'"`]+)\1\s*\)/g
const ASSET_MENTION_RE = /R\.asset\(|assets\//
const DATA_FILE = 'data.js'
const DATA_FOLDER = 'data/'
const FILE_NAME_GLUE_RE = /[-_]/g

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

function toKeptPiece(piece, { files, assets, read, privateText, folder }) {
  const content = files[piece.file]
  const sources = readFromRepo(piece, read)
  const pieceAssets = copiedFromRepo(content, assets)

  if (!sources || !pieceAssets) return null
  if (holdsPrivateText([piece.file.replace(FILE_NAME_GLUE_RE, ' '), piece.draws, content].join('\n'), privateText)) {
    return null
  }

  return { repo: sources[0].repo, folder, file: piece.file, draws: piece.draws, content, sources, assets: pieceAssets }
}

function videoData(files) {
  return Object.entries(files)
    .filter(([path]) => path === DATA_FILE || path.startsWith(DATA_FOLDER))
    .map(([, content]) => content)
    .join('\n')
}

export function collectUiPieces({ video, files, assets, readSources, requests }) {
  const { brief } = video
  const { pieces } = parseUiPieces(files, brief.repos)
  const context = {
    files,
    assets,
    read: mapReadSources(readSources),
    privateText: buildPrivateText({ video, requests, data: videoData(files) }),
    folder: brief.path ?? '',
  }

  return { total: pieces.length, kept: pieces.map(piece => toKeptPiece(piece, context)).filter(Boolean) }
}

export async function keepUiPieces(job) {
  const [files, assets, readSources, requests] = await Promise.all([
    readProjectFiles(job.id),
    loadVideoAssets(job.videoId),
    listReadSources(job.id),
    listVideoRequests(job.videoId),
  ])
  const { total, kept } = collectUiPieces({ video: job.video, files, assets, readSources, requests })

  if (total === 0) return

  await saveUiPieces(kept)
  console.log(`[videos] Kept ${kept.length} of the ${total} UI pieces of version ${job.id} for the next videos.`)
}

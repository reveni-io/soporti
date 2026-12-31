import { hashFiles } from '../repo-pool/index.js'
import { listProjectFiles, readProjectFiles } from '../db/video-files.js'
import { listReadSources } from '../db/video-versions.js'
import { copyUiPiecesToVersion, deleteUiPieces, listUiPieces, readUiPieces } from '../db/video-ui-pieces.js'
import { groupPathsByRepo, normalizeSourcePath, sourceKey } from './sources.js'
import { keepSelfContained, parseUiPieces, readsUnmergedCode } from './ui-pieces.js'
import { BYTES_PER_KB, BYTES_PER_MB, UI_PIECES_MANIFEST, UI_TOKENS_FILE } from '../constants.js'

const MAX_SEEDED_PIECES = 12
const MAX_SEEDED_BYTES = 512 * BYTES_PER_KB
const MAX_SEEDED_ASSETS_BYTES = 5 * BYTES_PER_MB
const MANIFEST_INDENT = 2
const TOKENS_RANK = 0
const SCENE_PIECE_RANK = 1
const OTHER_PIECE_RANK = 2

function repoFilesOf(piece) {
  return [...piece.sources, ...piece.assets.map(asset => ({ ...asset.source, sha: asset.sha256 }))]
}

async function hashRepo(repo, paths) {
  try {
    return await hashFiles(repo, [...paths])
  } catch (err) {
    console.error('[videos] Failed to compare the UI pieces of a repository with its files:', repo, err.message)
    return null
  }
}

async function hashRepoFiles(pieces) {
  const groups = [...groupPathsByRepo(pieces.flatMap(repoFilesOf))]
  const hashes = await Promise.all(groups.map(([repo, paths]) => hashRepo(repo, paths)))

  return new Map(groups.map(([repo], index) => [repo, hashes[index]]))
}

function hashOf(file, hashes) {
  const repoHashes = hashes.get(file.repo)

  return repoHashes ? repoHashes.get(file.path) : null
}

function comparePiece(piece, hashes) {
  const files = repoFilesOf(piece)
  const current = files.map(file => hashOf(file, hashes))

  if (current.includes(null)) return { piece, isUsable: false, isGone: false }
  if (current.includes(undefined)) return { piece, isUsable: false, isGone: true }

  const changed = files.filter((file, index) => current[index] !== file.sha)

  return { piece, isUsable: true, isGone: false, changed: changed.map(({ repo, path }) => ({ repo, path })) }
}

function rankOf(piece, sceneSources) {
  if (piece.file === UI_TOKENS_FILE) return TOKENS_RANK

  return piece.sources.some(source => sceneSources.has(sourceKey(source))) ? SCENE_PIECE_RANK : OTHER_PIECE_RANK
}

function sumBytes(items) {
  return items.reduce((total, item) => total + item.bytes, 0)
}

function fits(items) {
  const pieces = items.map(item => item.piece)
  const assets = pieces.flatMap(piece => piece.assets)
  const byName = new Map(assets.map(asset => [asset.name, asset]))
  const hasClashes = assets.some(asset => byName.get(asset.name).sha256 !== asset.sha256)

  if (hasClashes || pieces.length > MAX_SEEDED_PIECES) return false

  return sumBytes(pieces) <= MAX_SEEDED_BYTES && sumBytes([...byName.values()]) <= MAX_SEEDED_ASSETS_BYTES
}

function choosePieces(usable, storyboard) {
  const sceneSources = new Set(
    storyboard.scenes
      .flatMap(scene => scene.sources ?? [])
      .map(({ repo, path }) => {
        return sourceKey({ repo, path: normalizeSourcePath(path) })
      })
  )
  const ranked = usable.toSorted((a, b) => rankOf(a.piece, sceneSources) - rankOf(b.piece, sceneSources))

  return ranked.reduce(addIfFits, [])
}

function addIfFits(chosen, item) {
  if (chosen.some(other => other.piece.file === item.piece.file)) return chosen

  return fits([...chosen, item]) ? [...chosen, item] : chosen
}

function buildManifest(chosen) {
  const entries = chosen.map(({ piece }) => {
    return [piece.file, { draws: piece.draws, sources: piece.sources.map(({ repo, path }) => ({ repo, path })) }]
  })

  return JSON.stringify(Object.fromEntries(entries), null, MANIFEST_INDENT)
}

function readCopiedSources(chosen) {
  const changedKeys = new Set(chosen.flatMap(({ changed }) => changed.map(sourceKey)))

  return chosen
    .flatMap(({ piece }) => piece.sources)
    .filter(source => !changedKeys.has(sourceKey(source)))
    .map(({ repo, path, sha }) => ({ repo, path, sha }))
}

function buildCopy(chosen) {
  const files = Object.fromEntries(chosen.map(({ piece }) => [piece.file, piece.content]))
  const assets = new Map(chosen.flatMap(({ piece }) => piece.assets.map(asset => [asset.name, asset])))

  return {
    files: { ...files, [UI_PIECES_MANIFEST]: buildManifest(chosen) },
    assets: [...assets.values()],
    readSources: readCopiedSources(chosen),
  }
}

function isFromRepos(piece, repos) {
  return repoFilesOf(piece).every(file => repos.includes(file.repo))
}

function toPromptEntry({ piece, changed }) {
  return { file: piece.file, draws: piece.draws, changed }
}

async function compareRepoPieces(brief) {
  const kept = await listUiPieces({ repos: brief.repos, folder: brief.path ?? '' })
  const pieces = kept.filter(piece => isFromRepos(piece, brief.repos))
  const hashes = await hashRepoFiles(pieces)

  return { compared: pieces.map(piece => comparePiece(piece, hashes)), kitFiles: kept.map(piece => piece.file) }
}

function selfContained(copied, kitFiles) {
  const kept = keepSelfContained(
    kitFiles,
    copied.map(item => item.piece)
  )

  return copied.filter(item => kept.includes(item.piece))
}

function withContent(item, read) {
  const full = read.get(item.piece.id)

  if (!full || full.updatedAt.getTime() !== item.piece.updatedAt.getTime()) return []

  return [{ ...item, piece: { ...item.piece, content: full.content, assets: full.assets } }]
}

async function readChosen(chosen) {
  const read = await readUiPieces(chosen.map(item => item.piece.id))
  const byId = new Map(read.map(piece => [piece.id, piece]))

  return chosen.flatMap(item => withContent(item, byId))
}

async function copyRepoPieces(job) {
  const { compared, kitFiles } = await compareRepoPieces(job.video.brief)

  await deleteUiPieces(compared.filter(item => item.isGone).map(item => item.piece))

  const chosen = choosePieces(
    compared.filter(item => item.isUsable),
    job.video.storyboard
  )
  const copied = chosen.length === 0 ? [] : selfContained(await readChosen(chosen), kitFiles)

  if (copied.length === 0) return []

  await copyUiPiecesToVersion({ versionId: job.id, videoId: job.videoId, ...buildCopy(copied) })

  return copied.map(toPromptEntry)
}

async function describeResumedPieces(job) {
  const [files, readSources] = await Promise.all([readProjectFiles(job.id), listReadSources(job.id)])
  const read = new Set(readSources.map(sourceKey))

  return parseUiPieces(files, job.video.brief.repos).pieces.map(piece => {
    return {
      file: piece.file,
      draws: piece.draws,
      changed: piece.sources.filter(source => !read.has(sourceKey(source))),
    }
  })
}

export async function seedUiPieces(job) {
  if (job.basedOn !== null || job.video.brief.repos.length === 0) return { uiPieces: [], isSeeded: false }
  if (job.resume) return { uiPieces: await describeResumedPieces(job), isSeeded: false }
  if (readsUnmergedCode(job.video.brief)) return { uiPieces: [], isSeeded: false }
  if ((await listProjectFiles(job.id)).length > 0) return { uiPieces: [], isSeeded: false }

  const uiPieces = await copyRepoPieces(job)

  return { uiPieces, isSeeded: uiPieces.length > 0 }
}

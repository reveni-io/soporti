import { hashFiles } from '../repo-pool/index.js'
import { listProjectFiles, readProjectFiles } from '../db/video-files.js'
import { copyUiPiecesToVersion, deleteUiPieces, listUiPieces } from '../db/video-ui-pieces.js'
import { groupPathsByRepo, normalizeSourcePath, sourceKey } from './sources.js'
import { listUiFiles } from './ui-pieces.js'
import { UI_PIECES_MANIFEST, UI_TOKENS_FILE } from '../constants.js'

const KB = 1024
const MB = 1024 * KB
const MAX_SEEDED_PIECES = 12
const MAX_SEEDED_BYTES = 512 * KB
const MAX_SEEDED_ASSETS_BYTES = 5 * MB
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

function comparePiece(piece, hashes) {
  const files = repoFilesOf(piece)

  if (files.some(file => !hashes.get(file.repo))) return { piece, isUsable: false, isGone: false }

  const current = files.map(file => hashes.get(file.repo).get(file.path))

  if (current.some(sha => !sha)) return { piece, isUsable: false, isGone: true }

  const changed = files.filter((file, index) => current[index] !== file.sha)

  return { piece, isUsable: true, isGone: false, changed: changed.map(({ repo, path }) => ({ repo, path })) }
}

function rankOf(piece, sceneSources) {
  if (piece.file === UI_TOKENS_FILE) return TOKENS_RANK

  return piece.sources.some(source => sceneSources.has(sourceKey(source))) ? SCENE_PIECE_RANK : OTHER_PIECE_RANK
}

function sumBytes(values) {
  return values.reduce((total, value) => total + Buffer.byteLength(value), 0)
}

function fits(items) {
  const pieces = items.map(item => item.piece)
  const assets = pieces.flatMap(piece => piece.assets)
  const byName = new Map(assets.map(asset => [asset.name, asset]))
  const clashes = assets.some(asset => byName.get(asset.name).sha256 !== asset.sha256)

  if (clashes || pieces.length > MAX_SEEDED_PIECES) return false

  return (
    sumBytes(pieces.map(piece => piece.content)) <= MAX_SEEDED_BYTES &&
    sumBytes([...byName.values()].map(asset => asset.data)) <= MAX_SEEDED_ASSETS_BYTES
  )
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

function unchangedSources({ piece, changed }) {
  const changedKeys = new Set(changed.map(sourceKey))

  return piece.sources.filter(source => !changedKeys.has(sourceKey(source)))
}

function buildCopy(chosen) {
  const files = Object.fromEntries(chosen.map(({ piece }) => [piece.file, piece.content]))
  const assets = new Map(chosen.flatMap(({ piece }) => piece.assets.map(asset => [asset.name, asset])))

  return {
    files: { ...files, [UI_PIECES_MANIFEST]: buildManifest(chosen) },
    assets: [...assets.values()],
    readSources: chosen.flatMap(unchangedSources).map(({ repo, path, sha }) => ({ repo, path, sha })),
  }
}

function isFromRepos(piece, repos) {
  return repoFilesOf(piece).every(file => repos.includes(file.repo))
}

function toPromptEntry({ piece, changed }) {
  return { file: piece.file, draws: piece.draws, changed }
}

function firstOfEachFile(items) {
  return items.filter((item, index) => items.findIndex(other => other.piece.file === item.piece.file) === index)
}

async function compareRepoPieces(brief) {
  const kept = await listUiPieces({ repos: brief.repos, folder: brief.path ?? '' })
  const pieces = kept.filter(piece => isFromRepos(piece, brief.repos))
  const hashes = await hashRepoFiles(pieces)

  return pieces.map(piece => comparePiece(piece, hashes))
}

async function describeResumedPieces(job) {
  const files = await readProjectFiles(job.id)

  if (listUiFiles(files).length === 0) return []

  const compared = await compareRepoPieces(job.video.brief)
  const untouched = compared.filter(item => item.isUsable && files[item.piece.file] === item.piece.content)

  return firstOfEachFile(untouched).map(toPromptEntry)
}

async function copyRepoPieces(job) {
  const compared = await compareRepoPieces(job.video.brief)

  await deleteUiPieces(compared.filter(item => item.isGone).map(item => item.piece))

  const chosen = choosePieces(
    compared.filter(item => item.isUsable),
    job.video.storyboard
  )

  if (chosen.length === 0) return []

  await copyUiPiecesToVersion({ versionId: job.id, videoId: job.videoId, ...buildCopy(chosen) })

  return chosen.map(toPromptEntry)
}

export async function seedUiPieces(job) {
  if (job.basedOn !== null || job.video.brief.repos.length === 0) return { uiPieces: [], isSeeded: false }
  if (job.resume) return { uiPieces: await describeResumedPieces(job), isSeeded: false }
  if ((await listProjectFiles(job.id)).length > 0) return { uiPieces: [], isSeeded: false }

  const uiPieces = await copyRepoPieces(job)

  return { uiPieces, isSeeded: uiPieces.length > 0 }
}

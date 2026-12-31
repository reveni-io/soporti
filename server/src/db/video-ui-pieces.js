import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { videoAssets, videoFiles, videoUiPieceAssets, videoUiPieces, videoVersions } from './schema.js'

function pieceKey({ repo, folder, file }) {
  return `${repo}\n${folder}\n${file}`
}

async function savePiece(tx, { repo, folder, file, draws, content, sources, assets }) {
  const [saved] = await tx
    .insert(videoUiPieces)
    .values({ repo, folder, file, draws, content, sources })
    .onConflictDoUpdate({
      target: [videoUiPieces.repo, videoUiPieces.folder, videoUiPieces.file],
      set: { draws, content, sources, updatedAt: new Date() },
    })
    .returning({ id: videoUiPieces.id })

  await tx.delete(videoUiPieceAssets).where(eq(videoUiPieceAssets.pieceId, saved.id))

  if (assets.length === 0) return

  await tx.insert(videoUiPieceAssets).values(assets.map(asset => ({ ...asset, pieceId: saved.id })))
}

export async function saveUiPieces(pieces) {
  if (pieces.length === 0) return

  const ordered = pieces.toSorted((a, b) => (pieceKey(a) < pieceKey(b) ? -1 : 1))

  await getDb().transaction(async tx => {
    for (const piece of ordered) await savePiece(tx, piece)
  })
}

function toPieceAsset({ name, mimeType, data, sha256, source }) {
  return { name, mimeType, data, sha256, source }
}

function toAssetSummary({ name, sha256, source, bytes }) {
  return { name, sha256, source, bytes }
}

function withAssets(pieces, assets, toAsset) {
  return pieces.map(piece => {
    return { ...piece, assets: assets.filter(asset => asset.pieceId === piece.id).map(toAsset) }
  })
}

export async function listUiPieces({ repos, folder }) {
  const pieces = await getDb()
    .select({
      id: videoUiPieces.id,
      file: videoUiPieces.file,
      draws: videoUiPieces.draws,
      sources: videoUiPieces.sources,
      updatedAt: videoUiPieces.updatedAt,
      bytes: sql`octet_length(${videoUiPieces.content})`.mapWith(Number),
    })
    .from(videoUiPieces)
    .where(and(inArray(videoUiPieces.repo, repos), eq(videoUiPieces.folder, folder)))
    .orderBy(desc(videoUiPieces.updatedAt), asc(videoUiPieces.id))

  if (pieces.length === 0) return []

  const assets = await getDb()
    .select({
      pieceId: videoUiPieceAssets.pieceId,
      name: videoUiPieceAssets.name,
      sha256: videoUiPieceAssets.sha256,
      source: videoUiPieceAssets.source,
      bytes: sql`octet_length(${videoUiPieceAssets.data})`.mapWith(Number),
    })
    .from(videoUiPieceAssets)
    .where(
      inArray(
        videoUiPieceAssets.pieceId,
        pieces.map(piece => piece.id)
      )
    )

  return withAssets(pieces, assets, toAssetSummary)
}

export async function readUiPieces(ids) {
  const pieces = await getDb()
    .select({ id: videoUiPieces.id, content: videoUiPieces.content, updatedAt: videoUiPieces.updatedAt })
    .from(videoUiPieces)
    .where(inArray(videoUiPieces.id, ids))
  const assets = await getDb()
    .select({
      pieceId: videoUiPieceAssets.pieceId,
      name: videoUiPieceAssets.name,
      mimeType: videoUiPieceAssets.mimeType,
      data: videoUiPieceAssets.data,
      sha256: videoUiPieceAssets.sha256,
      source: videoUiPieceAssets.source,
    })
    .from(videoUiPieceAssets)
    .where(inArray(videoUiPieceAssets.pieceId, ids))

  return withAssets(pieces, assets, toPieceAsset)
}

export async function deleteUiPieces(pieces) {
  for (const { id, sources } of pieces) {
    await getDb()
      .delete(videoUiPieces)
      .where(and(eq(videoUiPieces.id, id), sql`${videoUiPieces.sources} = ${JSON.stringify(sources)}::jsonb`))
  }
}

async function upsertAsset(tx, videoId, { name, mimeType, data, sha256, source }) {
  await tx
    .insert(videoAssets)
    .values({ videoId, name, mimeType, data, sha256, source })
    .onConflictDoUpdate({ target: [videoAssets.videoId, videoAssets.name], set: { mimeType, data, sha256, source } })
}

export async function copyUiPiecesToVersion({ versionId, videoId, files, assets, readSources }) {
  await getDb().transaction(async tx => {
    await tx.insert(videoFiles).values(Object.entries(files).map(([path, content]) => ({ versionId, path, content })))
    for (const asset of assets) await upsertAsset(tx, videoId, asset)

    await tx
      .update(videoVersions)
      .set({ readSources: sql`${videoVersions.readSources} || ${JSON.stringify(readSources)}::jsonb` })
      .where(eq(videoVersions.id, versionId))
  })
}

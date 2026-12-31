import { eq } from 'drizzle-orm'
import { getDb } from './index.js'
import { videoUiPieceAssets, videoUiPieces } from './schema.js'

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

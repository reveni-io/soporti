import { hashFiles } from '../repo-pool/index.js'
import { groupPathsByRepo } from './sources.js'

export function pieceRepoFiles(piece) {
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

export async function hashRepoFiles(files) {
  const groups = [...groupPathsByRepo(files)]
  const hashes = await Promise.all(groups.map(([repo, paths]) => hashRepo(repo, paths)))

  return new Map(groups.map(([repo], index) => [repo, hashes[index]]))
}

export function hashOf(file, hashes) {
  const repoHashes = hashes.get(file.repo)

  return repoHashes ? repoHashes.get(file.path) : null
}

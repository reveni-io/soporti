import {
  filterExistingFiles,
  filterExistingFilesAt,
  hashFiles,
  hashFilesAt,
  pool,
  readBinaryFile,
  readBinaryFileAt,
} from '../repo-pool/index.js'
import { VIDEO_SOURCE_PULL_REQUEST } from '../constants.js'

async function releaseNothing() {}

export function isPullRequestSource(source) {
  return source?.kind === VIDEO_SOURCE_PULL_REQUEST
}

function mainBranchWorkspace({ isBranchUnread }) {
  return { workspaceFor: null, isBranchUnread, release: releaseNothing }
}

async function openWorkspace(brief) {
  const { source } = brief

  if (!isPullRequestSource(source)) return mainBranchWorkspace({ isBranchUnread: false })

  try {
    const { localPath, release } = await pool.acquireWorktree(source.repo, source.number)

    return { workspaceFor: repo => (repo === source.repo ? localPath : null), isBranchUnread: false, release }
  } catch (err) {
    console.error(
      '[videos] Failed to check out the branch of a pull request:',
      `${source.repo}#${source.number}`,
      err.message
    )

    return mainBranchWorkspace({ isBranchUnread: true })
  }
}

export async function withBriefWorkspace(brief, run) {
  const workspace = await openWorkspace(brief)

  try {
    return await run(workspace)
  } finally {
    await workspace.release()
  }
}

export function describeUnreadBranch(brief, workspace) {
  if (!workspace.isBranchUnread) return null

  const { repo, number } = brief.source

  return `Soporti could not read the branch of pull request #${number}, so it read ${repo} as it is on its default branch.`
}

export function filterExistingFilesIn(workspaceFor, repo, paths) {
  const localPath = workspaceFor?.(repo)

  return localPath ? filterExistingFilesAt(localPath, paths) : filterExistingFiles(repo, paths)
}

export function hashFilesIn(workspaceFor, repo, paths) {
  const localPath = workspaceFor?.(repo)

  return localPath ? hashFilesAt(localPath, paths) : hashFiles(repo, paths)
}

export function readBinaryFileIn(workspaceFor, repo, path, options) {
  const localPath = workspaceFor?.(repo)

  return localPath ? readBinaryFileAt(localPath, path, options) : readBinaryFile(repo, path, options)
}

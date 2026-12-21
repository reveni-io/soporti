import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { gitDiffAt } from '../repo-pool/index.js'
import { getPullRequest, listPullRequestFiles, compareCommits } from '../github/client.js'
import { buildGeneratedMatcher, classifyFiles, flagMinifiedFiles } from './diff.js'
import { buildSharedContext } from './context.js'
import { loadReviewHistory } from './history.js'
import { loadCiStatus } from './ci-status.js'
import { loadStandards } from './standards.js'
import { loadSpec } from './spec.js'
import { shortSha } from '../github/sanitize.js'

export function refreshTrigger(trigger, pr) {
  return {
    ...trigger,
    headSha: pr.head?.sha ?? trigger.headSha,
    headRef: pr.head?.ref ?? '',
    baseRef: pr.base?.ref ?? trigger.baseRef,
    baseSha: pr.base?.sha ?? null,
    title: pr.title ?? trigger.title,
    body: pr.body ?? '',
    draft: Boolean(pr.draft),
    authorLogin: pr.user?.login ?? trigger.authorLogin,
    changedLines: (pr.additions ?? 0) + (pr.deletions ?? 0),
  }
}

export async function loadPullRequestContext(trigger, { workspace, reviewerLogin = null, logger = console }) {
  const { repoFullName, prNumber, dedupeKey } = trigger
  const rootPath = workspace?.localPath ?? null

  const [files, gitattributes] = await Promise.all([
    listPullRequestFiles(repoFullName, prNumber),
    readGitattributes(rootPath),
  ])

  const latestPr = await getPullRequest(repoFullName, prNumber).catch(() => null)
  let headSha = trigger.headSha
  if (latestPr?.head?.sha && latestPr.head.sha !== headSha) {
    logger.log(`[review] Head moved to ${shortSha(latestPr.head.sha)} during file fetch on ${dedupeKey}`)
    headSha = latestPr.head.sha
  }

  const emptyFilenames = await findEmptyFiles(files, rootPath)
  const classifiedFiles = classifyFiles(files, { emptyFilenames, isGenerated: buildGeneratedMatcher(gitattributes) })

  const [history, ciStatus, standards, spec] = await Promise.all([
    loadReviewHistory({ repoFullName, prNumber, headSha, reviewerLogin, files }, { logger }),
    loadCiStatus({ repoFullName, headSha }, { logger }),
    loadStandards({ repoFullName, rootPath, files }, { logger }),
    loadSpec(trigger, { logger }),
  ])
  const diffBaseSha = await resolveDiffBase(
    { workspace, files: classifiedFiles, repoFullName, base: trigger.baseSha ?? trigger.baseRef, headSha },
    logger
  )
  const changedFiles = flagMinifiedFiles(await loadLocalPatches(classifiedFiles, { rootPath, diffBaseSha }, logger))

  const loadedTrigger = { ...trigger, headSha }
  const sharedContext = buildSharedContext({
    trigger: loadedTrigger,
    files: changedFiles,
    standards,
    spec,
    history,
    ciStatus,
  })

  return {
    trigger: loadedTrigger,
    latestPr,
    files,
    classifiedFiles,
    changedFiles,
    rootPath,
    diffBaseSha,
    history,
    ciStatus,
    standards,
    spec,
    sharedContext,
  }
}

async function readGitattributes(rootPath) {
  if (!rootPath) return ''

  try {
    return await readFile(path.join(rootPath, '.gitattributes'), 'utf-8')
  } catch {
    return ''
  }
}

async function resolveDiffBase({ workspace, files, repoFullName, base, headSha }, logger) {
  if (!workspace?.isPrHead) return null
  if (!files.some(needsLocalDiff)) return null

  try {
    const { mergeBaseSha } = await compareCommits(repoFullName, base, headSha)
    return mergeBaseSha
  } catch (err) {
    logger.warn(
      `[review] Could not resolve the merge base of ${repoFullName}@${shortSha(headSha)} (${err.message}); files without a GitHub patch cannot be diffed`
    )
    return null
  }
}

function needsLocalDiff(file) {
  return typeof file.patch !== 'string' && !file.empty
}

async function loadLocalPatches(files, { rootPath, diffBaseSha }, logger) {
  if (!diffBaseSha) return files

  const loaded = []
  for (const file of files) {
    loaded.push(needsInlinePatch(file) ? await withLocalPatch(file, rootPath, diffBaseSha, logger) : file)
  }

  return loaded
}

function needsInlinePatch(file) {
  return needsLocalDiff(file) && !file.generated
}

async function withLocalPatch(file, rootPath, diffBaseSha, logger) {
  try {
    return { ...file, patch: await gitDiffAt(rootPath, file.filename, { baseSha: diffBaseSha }) }
  } catch (err) {
    logger.warn(
      `[review] Could not diff ${file.filename} locally (${err.message}); the reviewer reads it with get_file_diff`
    )
    return file
  }
}

function mayBeEmpty(file) {
  return (
    file?.filename &&
    typeof file.patch !== 'string' &&
    (file.additions ?? 0) + (file.deletions ?? 0) === 0 &&
    file.status !== 'removed'
  )
}

async function findEmptyFiles(files, rootPath) {
  const empty = new Set()

  if (!rootPath) return empty

  const root = path.resolve(rootPath)
  const candidates = (files ?? []).filter(mayBeEmpty)

  await Promise.all(
    candidates.map(async file => {
      const resolved = path.resolve(root, file.filename)
      if (!resolved.startsWith(root + path.sep)) return
      try {
        const stats = await stat(resolved)
        if (stats.isFile() && stats.size === 0) empty.add(file.filename)
      } catch {}
    })
  )

  return empty
}

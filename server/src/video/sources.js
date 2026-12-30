import { filterExistingFilesIn } from './workspace.js'
import { MAX_VIDEO_SCENE_SOURCES } from '../constants.js'

const UNREAD_SOURCES_ERROR = "These files of the storyboard's screens were never opened:"
const LEADING_RELATIVE_RE = /^(\.?\/)+/

export function normalizeSourcePath(path) {
  return path.trim().replace(LEADING_RELATIVE_RE, '')
}

export function sourceKey({ repo, path }) {
  return `${repo}:${path}`
}

function normalizeSources(sources, repos) {
  const seen = new Set()

  return sources
    .map(source => ({ repo: source.repo.trim(), path: normalizeSourcePath(source.path) }))
    .filter(source => {
      const key = sourceKey(source)

      if (!source.path || !repos.includes(source.repo) || seen.has(key)) return false

      seen.add(key)
      return true
    })
}

export function mapReadSources(readSources) {
  return new Map(readSources.map(source => [sourceKey(source), source.sha ?? null]))
}

export function groupPathsByRepo(sources) {
  const groups = new Map()

  for (const { repo, path } of sources) {
    if (!groups.has(repo)) groups.set(repo, new Set())
    groups.get(repo).add(path)
  }

  return groups
}

export function describeSources(sources) {
  return [...groupPathsByRepo(sources)].map(([repo, paths]) => `${repo} (${[...paths].join(', ')})`).join('; ')
}

export function describeUnreadSources(pendingSources) {
  if (pendingSources.size === 0) return null

  return `${UNREAD_SOURCES_ERROR} ${describeSources(pendingSources.values())}.`
}

async function checkRepoPaths(repo, paths, workspaceFor) {
  try {
    return new Set(await filterExistingFilesIn(workspaceFor, repo, [...paths]))
  } catch (err) {
    console.error('[videos] Failed to check the source files of a video in a repository:', repo, err.message)
    return null
  }
}

async function findExistingPaths(sources, workspaceFor) {
  const groups = [...groupPathsByRepo(sources)]
  const existing = await Promise.all(groups.map(([repo, paths]) => checkRepoPaths(repo, paths, workspaceFor)))

  return new Map(groups.map(([repo], index) => [repo, existing[index]]))
}

function mayExist(existing, source) {
  const paths = existing.get(source.repo)

  if (paths === null) return true

  return paths.has(source.path)
}

export async function verifySceneSources(scenes, repos, workspaceFor = null) {
  const candidates = scenes.map(scene => normalizeSources(scene.sources, repos))
  const existing = await findExistingPaths(candidates.flat(), workspaceFor)

  return scenes.map((scene, index) => {
    const sources = candidates[index].filter(source => mayExist(existing, source))

    return { ...scene, sources: sources.slice(0, MAX_VIDEO_SCENE_SOURCES) }
  })
}

export async function resolvePendingSources(video, readSources, workspaceFor = null) {
  const read = new Set(readSources.map(sourceKey))
  const storyboardSources = video.storyboard.scenes.flatMap(scene => scene.sources ?? [])
  const unread = normalizeSources(storyboardSources, video.brief.repos).filter(source => !read.has(sourceKey(source)))
  const existing = await findExistingPaths(unread, workspaceFor)

  return {
    pending: unread.filter(source => mayExist(existing, source)),
    missing: unread.filter(source => !mayExist(existing, source)),
  }
}

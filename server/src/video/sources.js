import { filterExistingFiles } from '../repo-pool/index.js'
import { MAX_VIDEO_SCENE_SOURCES } from '../constants.js'

const LEADING_RELATIVE_RE = /^(\.?\/)+/

function normalizeSourcePath(path) {
  return path.trim().replace(LEADING_RELATIVE_RE, '')
}

function sourceKey({ repo, path }) {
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

function groupPathsByRepo(sources) {
  const groups = new Map()

  for (const { repo, path } of sources) {
    if (!groups.has(repo)) groups.set(repo, new Set())
    groups.get(repo).add(path)
  }

  return groups
}

async function keepExistingPaths(repo, paths) {
  try {
    return new Set(await filterExistingFiles(repo, [...paths]))
  } catch (err) {
    console.error('[videos] Failed to check the source files of a storyboard in a repository:', repo, err.message)
    return paths
  }
}

async function findExistingPaths(sources) {
  const groups = [...groupPathsByRepo(sources)]
  const existing = await Promise.all(groups.map(([repo, paths]) => keepExistingPaths(repo, paths)))

  return new Map(groups.map(([repo], index) => [repo, existing[index]]))
}

export async function verifySceneSources(scenes, repos) {
  const candidates = scenes.map(scene => normalizeSources(scene.sources, repos))
  const existing = await findExistingPaths(candidates.flat())

  return scenes.map((scene, index) => {
    const sources = candidates[index].filter(source => existing.get(source.repo).has(source.path))

    return { ...scene, sources: sources.slice(0, MAX_VIDEO_SCENE_SOURCES) }
  })
}

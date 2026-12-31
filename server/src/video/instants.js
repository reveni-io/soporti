import { listInstantVersions } from '../db/video-versions.js'
import { withSceneIds } from './scenes.js'
import { MS_PER_SECOND } from '../constants.js'

const MAX_INSTANTS = 5
const STEPS_PER_SECOND = 10

function parseInstant(value) {
  const hasVersion = Number.isInteger(value?.version) && value.version > 0
  const hasSecond = Number.isFinite(value?.second) && value.second >= 0

  if (!hasVersion || !hasSecond) return { error: 'Every instant needs the number of a version and a second of it.' }

  return { value: { version: value.version, second: Math.round(value.second * STEPS_PER_SECOND) / STEPS_PER_SECOND } }
}

function instantKey(instant) {
  return `${instant.version}:${instant.second}`
}

export function parseInstants(value) {
  if (value === undefined || value === null) return { value: [] }
  if (!Array.isArray(value)) return { error: 'Instants must be a list.' }
  if (value.length > MAX_INSTANTS) return { error: `Comment on at most ${MAX_INSTANTS} instants in one message.` }

  const parsed = value.map(parseInstant)
  const invalid = parsed.find(item => item.error)

  if (invalid) return invalid

  const instants = parsed.map(item => item.value)

  if (new Set(instants.map(instantKey)).size < instants.length) return { error: 'Each instant goes once in a message.' }

  return { value: instants }
}

function findScene(storyboard, second) {
  const scenes = storyboard?.scenes ?? []
  const scene =
    scenes.find(item => second >= item.start && second < item.end) ?? scenes.findLast(item => second >= item.start)

  return scene ? { id: scene.id, title: scene.title } : null
}

function checkInstant(instant, version) {
  if (!version) return `Version ${instant.version} of this video does not exist.`
  if (!version.previewReady || version.durationMs === null) {
    return `Version ${instant.version} is not ready yet. Comment on it once it is.`
  }
  if (instant.second * MS_PER_SECOND > version.durationMs) {
    return `Version ${instant.version} lasts ${version.durationMs / MS_PER_SECOND} s: ${instant.second} s is past its end.`
  }

  return null
}

export async function resolveInstants(video, instants) {
  if (instants.length === 0) return { value: [] }

  const versions = await listInstantVersions(video.id)

  if (versions.length === 0) return { error: 'This video has no version to comment on yet.' }

  const byNumber = new Map(versions.map(version => [version.version, version]))
  const error = instants.map(instant => checkInstant(instant, byNumber.get(instant.version))).find(Boolean)

  if (error) return { error }

  return {
    value: instants.map(instant => {
      const { storyboard } = byNumber.get(instant.version)

      return { ...instant, scene: findScene(withSceneIds(storyboard), instant.second) }
    }),
  }
}

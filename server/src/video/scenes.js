import { randomBytes } from 'node:crypto'
import { MAX_VIDEO_DURATION_SECONDS, MIN_VIDEO_DURATION_SECONDS } from '../constants.js'

const SCENE_ID_BYTES = 4
const LEGACY_ID_PREFIX = 'scene-'
const TIME_STEPS_PER_SECOND = 10
const MAX_ON_SCREEN_TEXT_LENGTH = 500
const TRAILING_HIGH_SURROGATE_RE = /[\uD800-\uDBFF]$/
const MAX_SCENE_ID_LENGTH = 64
const MIN_SCENE_STEPS = 1
const MAX_SCENE_STEPS = MAX_VIDEO_DURATION_SECONDS * TIME_STEPS_PER_SECOND

export function roundTime(seconds) {
  return Math.round(seconds * TIME_STEPS_PER_SECOND) / TIME_STEPS_PER_SECOND
}

function newSceneId(taken) {
  let id = randomBytes(SCENE_ID_BYTES).toString('hex')

  while (taken.has(id)) id = randomBytes(SCENE_ID_BYTES).toString('hex')
  taken.add(id)

  return id
}

export function assignSceneIds(scenes, knownIds = new Set()) {
  const taken = new Set(knownIds)
  const kept = new Set()

  return scenes.map(scene => {
    if (!knownIds.has(scene.id) || kept.has(scene.id)) return { ...scene, id: newSceneId(taken) }

    kept.add(scene.id)
    return scene
  })
}

function capText(text) {
  const cut = text.slice(0, MAX_ON_SCREEN_TEXT_LENGTH)

  return cut.replace(TRAILING_HIGH_SURROGATE_RE, '')
}

export function capSceneTexts(scenes) {
  return scenes.map(scene => ({ ...scene, onScreenText: capText(scene.onScreenText) }))
}

export function withSceneIds(storyboard) {
  if (!storyboard) return storyboard

  const scenes = storyboard.scenes.map((scene, index) => {
    return { ...scene, id: scene.id ?? `${LEGACY_ID_PREFIX}${index + 1}` }
  })

  return { ...storyboard, scenes }
}

function parseSceneId(value) {
  if (typeof value !== 'string' || !value || value.length > MAX_SCENE_ID_LENGTH) {
    return { error: 'Every scene needs the id the storyboard gave it.' }
  }

  return { value }
}

function parseOnScreenText(value) {
  if (typeof value !== 'string') return { error: 'The text on screen of every scene must be text.' }
  if (value.length > MAX_ON_SCREEN_TEXT_LENGTH) {
    return { error: `The text on screen of a scene is too long (max ${MAX_ON_SCREEN_TEXT_LENGTH} characters).` }
  }

  return { value }
}

function parseSceneSteps(value) {
  const steps = Math.round(value * TIME_STEPS_PER_SECOND)

  if (!Number.isFinite(value) || steps < MIN_SCENE_STEPS || steps > MAX_SCENE_STEPS) {
    return {
      error: `Every scene must last from ${MIN_SCENE_STEPS / TIME_STEPS_PER_SECOND} to ${MAX_VIDEO_DURATION_SECONDS} seconds.`,
    }
  }

  return { value: steps }
}

function parseSceneEdit(scene) {
  if (!scene || typeof scene !== 'object') return { error: 'Every scene must be an object.' }

  const fields = [parseSceneId(scene.id), parseOnScreenText(scene.onScreenText), parseSceneSteps(scene.durationSeconds)]
  const failed = fields.find(field => field.error)

  if (failed) return failed

  const [id, onScreenText, steps] = fields.map(field => field.value)

  return { value: { id, onScreenText, steps } }
}

function checkTotal(edits) {
  const steps = edits.reduce((sum, edit) => sum + edit.steps, 0)

  if (steps < MIN_VIDEO_DURATION_SECONDS * TIME_STEPS_PER_SECOND || steps > MAX_SCENE_STEPS) {
    return `The video must last from ${MIN_VIDEO_DURATION_SECONDS} to ${MAX_VIDEO_DURATION_SECONDS} seconds in total.`
  }

  return null
}

export function parseStoryboardEdit(body) {
  const scenes = body?.scenes

  if (!Array.isArray(scenes) || scenes.length === 0) return { error: 'Keep at least one scene.' }

  const parsed = scenes.map(parseSceneEdit)
  const failed = parsed.find(scene => scene.error)

  if (failed) return failed

  const edits = parsed.map(scene => scene.value)

  if (new Set(edits.map(edit => edit.id)).size !== edits.length) return { error: 'A scene appears more than once.' }

  const totalError = checkTotal(edits)

  if (totalError) return { error: totalError }

  return { value: edits }
}

export function applyStoryboardEdit(storyboard, edits) {
  const byId = new Map(storyboard.scenes.map(scene => [scene.id, scene]))

  if (edits.some(edit => !byId.has(edit.id))) return { error: 'A scene of the edit is no longer in the storyboard.' }

  let elapsed = 0
  const scenes = edits.map(edit => {
    const start = elapsed / TIME_STEPS_PER_SECOND
    elapsed += edit.steps

    return { ...byId.get(edit.id), onScreenText: edit.onScreenText, start, end: elapsed / TIME_STEPS_PER_SECOND }
  })

  return { value: { ...storyboard, durationSeconds: elapsed / TIME_STEPS_PER_SECOND, scenes } }
}

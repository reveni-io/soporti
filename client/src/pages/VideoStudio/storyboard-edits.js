import { VIDEO_MAX_DURATION_SECONDS, VIDEO_MIN_DURATION_SECONDS } from '../../constants.js'

const TENTHS_PER_SECOND = 10
const MIN_SCENE_SECONDS = 1
const MAX_SCENE_SECONDS = 30
const STEP_SECONDS = 1

function roundTenth(seconds) {
  return Math.round(seconds * TENTHS_PER_SECOND) / TENTHS_PER_SECOND
}

function findScene(scenes, id) {
  return scenes.find(scene => scene.id === id)
}

export function toEditableScenes(storyboard) {
  return storyboard.scenes.map(scene => ({ ...scene, durationSeconds: roundTenth(scene.end - scene.start) }))
}

export function totalSeconds(scenes) {
  return roundTenth(scenes.reduce((total, scene) => total + scene.durationSeconds, 0))
}

export function sceneStarts(scenes) {
  return scenes.map((_scene, index) => totalSeconds(scenes.slice(0, index)))
}

export function setSceneText(scenes, id, onScreenText) {
  return scenes.map(scene => (scene.id === id ? { ...scene, onScreenText } : scene))
}

export function setSceneNarration(scenes, id, narration) {
  return scenes.map(scene => (scene.id === id ? { ...scene, narration, narrationSeconds: null } : scene))
}

export function moveScene(scenes, id, offset) {
  const index = scenes.findIndex(scene => scene.id === id)
  const target = index + offset

  if (target < 0 || target >= scenes.length) return scenes

  const moved = scenes.filter(scene => scene.id !== id)
  moved.splice(target, 0, scenes[index])

  return moved
}

export function canRemoveScene(scenes, id) {
  const rest = totalSeconds(scenes) - findScene(scenes, id).durationSeconds

  return scenes.length > 1 && roundTenth(rest) >= VIDEO_MIN_DURATION_SECONDS
}

export function removeScene(scenes, id) {
  if (!canRemoveScene(scenes, id)) return scenes

  return scenes.filter(scene => scene.id !== id)
}

function steppedDuration(scenes, scene, direction) {
  const current = scene.durationSeconds
  const rest = roundTenth(totalSeconds(scenes) - current)
  const lowest = Math.max(Math.min(MIN_SCENE_SECONDS, current), VIDEO_MIN_DURATION_SECONDS - rest)
  const highest = Math.min(Math.max(MAX_SCENE_SECONDS, current), VIDEO_MAX_DURATION_SECONDS - rest)

  return roundTenth(Math.min(Math.max(current + direction * STEP_SECONDS, lowest), highest))
}

export function canStepDuration(scenes, id, direction) {
  const scene = findScene(scenes, id)

  return steppedDuration(scenes, scene, direction) !== scene.durationSeconds
}

export function stepDuration(scenes, id, direction) {
  const scene = findScene(scenes, id)
  const durationSeconds = steppedDuration(scenes, scene, direction)

  return scenes.map(item => (item.id === id ? { ...item, durationSeconds } : item))
}

function toSceneEdit({ id, onScreenText, durationSeconds, narration }) {
  const edit = { id, onScreenText, durationSeconds }

  if (typeof narration !== 'string') return edit

  return { ...edit, narration }
}

export function toStoryboardEdit(scenes) {
  return scenes.map(toSceneEdit)
}

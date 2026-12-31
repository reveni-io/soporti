import { findScene, toInstantSecond } from '../../instants.js'

function toSceneRef(scene) {
  return scene ? { id: scene.id, title: scene.title } : null
}

export function useInstantCapture({ player, scenes, version, onCapture }) {
  async function capture() {
    const second = toInstantSecond(await player.pause())

    onCapture({ version, second, scene: toSceneRef(findScene(scenes, second)) })
  }

  return { second: toInstantSecond(player.time), capture }
}

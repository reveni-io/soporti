const STEPS_PER_SECOND = 10

export function toInstantSecond(time) {
  return Math.round(time * STEPS_PER_SECOND) / STEPS_PER_SECOND
}

export function isSameInstant(first, second) {
  return first.version === second.version && first.second === second.second
}

export function sortInstants(instants) {
  return [...instants].sort((first, second) => first.version - second.version || first.second - second.second)
}

export function findScene(scenes, second) {
  return (
    scenes.find(scene => second >= scene.start && second < scene.end) ??
    scenes.findLast(scene => second >= scene.start) ??
    null
  )
}

export function listSentInstants(messages, version) {
  const instants = messages.flatMap(message => message.instants ?? []).filter(instant => instant.version === version)

  return instants.filter((instant, index) => instants.findIndex(other => isSameInstant(other, instant)) === index)
}

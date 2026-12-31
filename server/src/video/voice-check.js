const TIME_EPSILON = 1e-3
const SHOWN_STEPS_PER_SECOND = 100

function seconds(value) {
  return `${Math.round(value * SHOWN_STEPS_PER_SECOND) / SHOWN_STEPS_PER_SECOND} s`
}

function countPlacements(voices) {
  const counts = new Map()

  for (const voice of voices) counts.set(voice.sceneId, (counts.get(voice.sceneId) ?? 0) + 1)

  return counts
}

function describeCount(sceneId, count) {
  if (count === 0) {
    return `The voiceover of scene ${sceneId} is never placed: call R.voice("${sceneId}", t) once, at the second that scene starts speaking.`
  }

  return `The voiceover of scene ${sceneId} is placed ${count} times: place it exactly once.`
}

function describeOverlap(previous, voice) {
  return `The voiceover of scene ${voice.sceneId} starts at ${seconds(voice.from)}, before the one of scene ${previous.sceneId} ends at ${seconds(previous.to)}: two voices never speak at once.`
}

function findOverlaps(voices) {
  const sorted = voices.toSorted((a, b) => a.from - b.from)
  const overlaps = []
  let longest = sorted[0]

  for (const voice of sorted.slice(1)) {
    if (voice.from < longest.to - TIME_EPSILON) overlaps.push(describeOverlap(longest, voice))
    if (voice.to > longest.to) longest = voice
  }

  return overlaps
}

function findLateEndings(voices, duration) {
  return voices
    .filter(voice => voice.to > duration + TIME_EPSILON)
    .map(voice => {
      return `The voiceover of scene ${voice.sceneId} ends at ${seconds(voice.to)}, after the video ends at ${seconds(duration)}: start it earlier or make the video longer.`
    })
}

export function checkVoices({ voices, clipIds }, duration) {
  const counts = countPlacements(voices)
  const countErrors = clipIds
    .filter(sceneId => counts.get(sceneId) !== 1)
    .map(sceneId => describeCount(sceneId, counts.get(sceneId) ?? 0))

  return [...countErrors, ...findOverlaps(voices), ...findLateEndings(voices, duration)]
}

const MS_PER_SECOND = 1000
const SYLLABLES = [
  { rate: 8.3, offset: 0, weight: 0.65 },
  { rate: 5.1, offset: 1.3, weight: 0.45 },
]
const PHRASE = { rate: 1.15, offset: 0.4, shape: 0.6 }

export function readDemoSpeechLevel(now = performance.now()) {
  const seconds = now / MS_PER_SECOND
  const syllables = SYLLABLES.reduce(
    (sum, wave) => sum + wave.weight * Math.max(0, Math.sin(seconds * wave.rate + wave.offset)),
    0
  )
  const phrase = Math.max(0, Math.sin(seconds * PHRASE.rate + PHRASE.offset)) ** PHRASE.shape

  return Math.min(1, syllables * phrase)
}

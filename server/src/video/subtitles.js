import { MS_PER_SECOND } from '../constants.js'

const MAX_LINE_LENGTH = 42
const MAX_CUE_LINES = 2
const SENTENCE_END_RE = /(?<=[.!?…])\s+/u
const WHITESPACE_RE = /\s+/u
const SECONDS_PER_MINUTE = 60
const MINUTES_PER_HOUR = 60
const CLOCK_DIGITS = 2
const MS_DIGITS = 3

function wrapWords(words) {
  const lines = []

  for (const word of words) {
    const last = lines.at(-1)

    if (last !== undefined && `${last} ${word}`.length <= MAX_LINE_LENGTH) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }

  return lines
}

function splitSentence(sentence) {
  const lines = wrapWords(sentence.split(WHITESPACE_RE).filter(Boolean))
  const cues = []

  for (let index = 0; index < lines.length; index += MAX_CUE_LINES) {
    cues.push(lines.slice(index, index + MAX_CUE_LINES).join('\n'))
  }

  return cues
}

function splitCues(text) {
  return text.trim().split(SENTENCE_END_RE).flatMap(splitSentence)
}

function timeCues(line) {
  const texts = splitCues(line.text)
  const total = texts.reduce((sum, text) => sum + text.length, 0)
  const span = line.to - line.from
  let elapsed = 0

  return texts.map(text => {
    const start = line.from + (span * elapsed) / total

    elapsed += text.length

    return { text, start, end: line.from + (span * elapsed) / total }
  })
}

function pad(value, length) {
  return String(value).padStart(length, '0')
}

function formatTimestamp(seconds) {
  const totalMs = Math.round(seconds * MS_PER_SECOND)
  const ms = totalMs % MS_PER_SECOND
  const totalSeconds = Math.floor(totalMs / MS_PER_SECOND)
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE)

  const hours = pad(Math.floor(minutes / MINUTES_PER_HOUR), CLOCK_DIGITS)
  const clock = `${hours}:${pad(minutes % MINUTES_PER_HOUR, CLOCK_DIGITS)}:${pad(totalSeconds % SECONDS_PER_MINUTE, CLOCK_DIGITS)}`

  return `${clock},${pad(ms, MS_DIGITS)}`
}

function isPlaced(line) {
  return Number.isFinite(line.from) && Number.isFinite(line.to) && line.to > line.from
}

export function hasSubtitles(script) {
  return Array.isArray(script) && script.some(isPlaced)
}

export function subtitleCues(script) {
  return script
    .filter(isPlaced)
    .toSorted((a, b) => a.from - b.from)
    .flatMap(timeCues)
}

export function buildSubtitles(script) {
  return subtitleCues(script)
    .map((cue, index) => `${index + 1}\n${formatTimestamp(cue.start)} --> ${formatTimestamp(cue.end)}\n${cue.text}\n`)
    .join('\n')
}

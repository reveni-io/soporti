import { PERCENT } from '../../../constants.js'

const DEFAULT_MIN_CONFIDENCE = 0.7

export function blankAnswer() {
  return { label: '', flag: false }
}

export function yesNoQuestion() {
  return {
    id: crypto.randomUUID(),
    text: '',
    answers: [
      { label: 'Yes', flag: true },
      { label: 'No', flag: false },
    ],
  }
}

export function customQuestion() {
  return { id: crypto.randomUUID(), text: '', answers: [blankAnswer(), blankAnswer()] }
}

export function replaceAt(list, index, item) {
  return list.map((current, position) => (position === index ? item : current))
}

export function removeAt(list, index) {
  return list.filter((_, position) => position !== index)
}

export function toPercent(fraction) {
  return Math.round(fraction * PERCENT)
}

export function toFraction(percent) {
  return Number(percent) / PERCENT
}

export function toggleMinConfidence(minConfidence) {
  return minConfidence === null ? DEFAULT_MIN_CONFIDENCE : null
}

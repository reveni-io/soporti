import { PERCENT } from '../../../../../constants.js'

export const TONE_OK = 'ok'
const TONE_WARN = 'warn'

function toPercent(fraction) {
  return Math.round(fraction * PERCENT)
}

export function isWarning(row) {
  return row.flagged || row.unsure
}

export function describeRow(row, minConfidence) {
  const sure = toPercent(row.confidence)

  if (row.answer === null) return { tone: TONE_WARN, status: 'Warn', text: 'Jev gave no answer.' }
  if (row.flagged) return { tone: TONE_WARN, status: 'Warn', text: `Marked Warn. Jev is ${sure}% sure.` }
  if (row.unsure) {
    return {
      tone: TONE_WARN,
      status: 'Not sure',
      text: `Jev is only ${sure}% sure, below the ${toPercent(minConfidence)}% you asked for.`,
    }
  }

  return { tone: TONE_OK, status: 'All good', text: `Jev is ${sure}% sure.` }
}

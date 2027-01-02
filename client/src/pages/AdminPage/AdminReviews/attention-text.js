import {
  MS_PER_DAY,
  REVIEWED_PR_STATE_MERGED,
  REVIEW_SEVERITIES,
  REVIEW_SEVERITY_CRITICAL,
  REVIEW_SEVERITY_MAJOR,
} from '../../../constants.js'
import { describeFailure } from './review-text.js'
import { capitalize } from './review-time.js'

const BLOCKING_SEVERITIES = [REVIEW_SEVERITY_CRITICAL, REVIEW_SEVERITY_MAJOR]

function describeFindings(count, bySeverity) {
  const shown = REVIEW_SEVERITIES.filter(severity => bySeverity[severity] > 0)
  const [top] = shown

  if (count === 1) return top ? `a ${top} finding` : 'a finding'
  if (shown.length === 1 && bySeverity[top] === count) return `${count} ${top} findings`

  return `${count} findings`
}

function describeBlocking(count, bySeverity) {
  const blocking = BLOCKING_SEVERITIES.find(severity => bySeverity[severity] > 0)

  if (!blocking || bySeverity[blocking] === count) return ''

  const howMany = bySeverity[blocking] === 1 ? 'one' : String(bySeverity[blocking])

  return `, ${howMany} of them ${blocking}`
}

function describeWait(waitingSince, now) {
  const days = Math.floor((new Date(now) - new Date(waitingSince)) / MS_PER_DAY)

  return days <= 1 ? 'since yesterday' : `for ${days} days`
}

export function isFailureNotice(attention) {
  return Boolean(attention) && attention.findings === 0
}

export function describeAttention(pr, now) {
  const { findings, bySeverity, waitingSince } = pr.attention

  if (findings === 0) return describeFailure(pr.review.reason)

  const what = describeFindings(findings, bySeverity)
  const blocking = describeBlocking(findings, bySeverity)

  if (pr.state === REVIEWED_PR_STATE_MERGED) return `Merged with ${what} nobody answered${blocking}`

  const verb = findings === 1 ? 'has' : 'have'

  return `${capitalize(what)} ${verb} no answer ${describeWait(waitingSince, now)}${blocking}`
}

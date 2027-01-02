import {
  REVIEW_ANSWER_CLOSED_UNANSWERED,
  REVIEW_ANSWER_DECLINED,
  REVIEW_ANSWER_FIXED,
  REVIEW_ANSWER_STATES,
  REVIEW_ANSWER_UNANSWERED,
  REVIEW_SEVERITIES,
} from '../../../constants.js'
import { shortSha } from './review-text.js'
import { formatDayAndClock } from './review-time.js'

const UNDERSCORE_RE = /_/g

export const ANSWER_LABELS = {
  [REVIEW_ANSWER_FIXED]: 'Fixed',
  [REVIEW_ANSWER_DECLINED]: 'Declined',
  [REVIEW_ANSWER_CLOSED_UNANSWERED]: 'Closed without an answer',
  [REVIEW_ANSWER_UNANSWERED]: 'No answer',
}

const ANSWER_COUNT_NAMES = {
  [REVIEW_ANSWER_FIXED]: 'fixed',
  [REVIEW_ANSWER_DECLINED]: 'declined',
  [REVIEW_ANSWER_CLOSED_UNANSWERED]: 'closed without an answer',
  [REVIEW_ANSWER_UNANSWERED]: 'without an answer',
}

export function answerModifier(state) {
  return state.replace(UNDERSCORE_RE, '-')
}

export function describeSeverityCounts(bySeverity) {
  return REVIEW_SEVERITIES.filter(severity => bySeverity[severity] > 0).map(severity => {
    return { severity, text: `${bySeverity[severity]} ${severity}` }
  })
}

export function countAnswers(byAnswer) {
  return REVIEW_ANSWER_STATES.reduce((sum, state) => sum + byAnswer[state], 0)
}

export function countAnswered(byAnswer) {
  return byAnswer[REVIEW_ANSWER_FIXED] + byAnswer[REVIEW_ANSWER_DECLINED]
}

export function describeAnswered(byAnswer) {
  return `${countAnswered(byAnswer)} of ${countAnswers(byAnswer)} answered`
}

export function countByAnswer(findings) {
  const counts = REVIEW_ANSWER_STATES.map(state => [state, findings.filter(finding => finding.state === state).length])

  return Object.fromEntries(counts)
}

export function answerParts(byAnswer) {
  return REVIEW_ANSWER_STATES.filter(state => byAnswer[state] > 0).map(state => {
    return { state, count: byAnswer[state], text: `${byAnswer[state]} ${ANSWER_COUNT_NAMES[state]}` }
  })
}

export function hasNoFindings(pr) {
  const { bySeverity, inText } = pr.findings
  const threaded = REVIEW_SEVERITIES.reduce((sum, severity) => sum + bySeverity[severity], 0)

  return pr.reviewsDone > 0 && threaded === 0 && inText === 0
}

export function describeLocation({ path, line }) {
  return line ? `${path}:${line}` : path
}

function lastDecision(replies) {
  return replies.findLast(reply => reply.decision)?.decision ?? null
}

function describeCheck(finding) {
  if (finding.fixedCheckedSha) {
    const isDeclined = lastDecision(finding.replies) === REVIEW_ANSWER_DECLINED
    const text = isDeclined ? 'Declined in the thread. Checked by Soporti in' : 'Checked by Soporti in'

    return { text, sha: shortSha(finding.fixedCheckedSha) }
  }

  return finding.state === REVIEW_ANSWER_FIXED ? { text: 'Not checked by Soporti yet' } : null
}

function describeSilence(finding, now) {
  if (finding.state === REVIEW_ANSWER_CLOSED_UNANSWERED) return { text: 'Closed on GitHub without an answer' }
  if (finding.state !== REVIEW_ANSWER_UNANSWERED) return null
  if (!finding.postedAt) return { text: 'Nobody has answered yet', isWarning: true }

  return { text: `Nobody has answered since ${formatDayAndClock(finding.postedAt, now)}`, isWarning: true }
}

export function describeFindingNews(finding, now) {
  const reply = finding.replies.at(-1)
  const check = describeCheck(finding)

  if (reply) return { quote: reply.body, note: check }

  return { quote: null, note: check ?? describeSilence(finding, now) }
}

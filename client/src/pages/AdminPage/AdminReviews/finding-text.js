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
const TRAILING_NEWLINE_RE = /\n$/
const FOCUS_LABELS = {
  'call-path': 'Follows the calls.',
  reproduction: 'Tries to reproduce it.',
  refutation: 'Tries to prove it wrong.',
}
const VERDICT_TEXTS = {
  confirmed: 'Confirmed.',
  downgraded: 'Confirmed, as less severe.',
  refuted: 'Found it wrong.',
  pre_existing: 'Found it was there before this pull request.',
  duplicate: 'Found it repeats another finding.',
}
const UNSETTLED_TEXT = 'Part of it could not be settled from the code.'
const CHECK_COUNT_WORDS = ['once', 'twice', 'three times', 'four times', 'five times']
const SILENT_THREADS = {
  [REVIEW_ANSWER_UNANSWERED]: 'No answers yet. The thread is still open on GitHub.',
  [REVIEW_ANSWER_CLOSED_UNANSWERED]: 'No answers. The thread was closed on GitHub.',
}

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

export function suggestedLines(suggestion) {
  return suggestion.replace(TRAILING_NEWLINE_RE, '').split('\n')
}

export function describeChecksTitle(checks) {
  const times = CHECK_COUNT_WORDS[checks.length - 1] ?? `${checks.length} times`

  return `Checked ${times} before posting`
}

export function describeCheckItem({ focus, verdict, checked, evidence }) {
  const outcome = [VERDICT_TEXTS[verdict], checked === false && UNSETTLED_TEXT].filter(Boolean).join(' ')

  return { focus: FOCUS_LABELS[focus] ?? null, evidence, outcome }
}

function timeOf(value) {
  if (!value) return Infinity

  return new Date(value).getTime()
}

export function orderConversation(finding) {
  const talks = finding.replies.map(reply => {
    return { key: `reply-${reply.id}`, author: reply.author, at: reply.createdAt, body: reply.body }
  })

  if (!finding.fixedCheckedSha) return talks

  const fixNote = { key: 'fix-check', author: null, at: finding.fixedCheckedAt, sha: finding.fixedCheckedSha }

  return [...talks, fixNote].sort((first, second) => timeOf(first.at) - timeOf(second.at))
}

export function describeSilentThread(finding) {
  if (finding.replies.length > 0) return null

  return SILENT_THREADS[finding.state] ?? null
}

import {
  REVIEW_ANSWER_CLOSED_UNANSWERED,
  REVIEW_ANSWER_DECLINED,
  REVIEW_ANSWER_FIXED,
  REVIEW_ANSWER_STATES,
  REVIEW_ANSWER_UNANSWERED,
  REVIEW_SEVERITIES,
} from '../../../constants.js'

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

export function describeAnswered(byAnswer) {
  const answered = byAnswer[REVIEW_ANSWER_FIXED] + byAnswer[REVIEW_ANSWER_DECLINED]

  return `${answered} of ${countAnswers(byAnswer)} answered`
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

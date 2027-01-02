import { useState } from 'react'
import {
  REVIEW_ANSWER_CLOSED_UNANSWERED,
  REVIEW_ANSWER_DECLINED,
  REVIEW_ANSWER_FIXED,
  REVIEW_ANSWER_STATES,
  REVIEW_ANSWER_UNANSWERED,
} from '../../../../../constants.js'
import { countAnswered, countByAnswer } from '../../finding-text.js'

const TAB_ALL = 'all'
const TABS = [
  { value: TAB_ALL, label: 'All', states: REVIEW_ANSWER_STATES },
  {
    value: REVIEW_ANSWER_UNANSWERED,
    label: 'No answer',
    states: [REVIEW_ANSWER_UNANSWERED, REVIEW_ANSWER_CLOSED_UNANSWERED],
  },
  { value: REVIEW_ANSWER_FIXED, label: 'Fixed', states: [REVIEW_ANSWER_FIXED] },
  { value: REVIEW_ANSWER_DECLINED, label: 'Declined', states: [REVIEW_ANSWER_DECLINED] },
]

function findingsIn(findings, tab) {
  return findings.filter(finding => tab.states.includes(finding.state))
}

function describeTitle(findings, byAnswer) {
  const noun = findings.length === 1 ? 'finding' : 'findings'

  return `${countAnswered(byAnswer)} of ${findings.length} ${noun} answered`
}

export function usePullRequestFindings(findings) {
  const [tab, setTab] = useState(TAB_ALL)
  const byAnswer = countByAnswer(findings)
  const tabs = TABS.map(option => ({ ...option, count: findingsIn(findings, option).length }))
  const shown = findingsIn(
    findings,
    TABS.find(option => option.value === tab)
  )

  return { tab, selectTab: setTab, tabs, byAnswer, title: describeTitle(findings, byAnswer), shown }
}

import { useState } from 'react'
import {
  REVIEW_ANSWER_CLOSED_UNANSWERED,
  REVIEW_ANSWER_DECLINED,
  REVIEW_ANSWER_FIXED,
  REVIEW_ANSWER_STATES,
  REVIEW_ANSWER_UNANSWERED,
} from '../../../../../constants.js'
import { countAnswered, countByAnswer } from '../../finding-text.js'
import { useNarrowScreen } from '../useNarrowScreen/useNarrowScreen.js'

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

function toggled(ids, id) {
  const next = new Set(ids)

  if (next.has(id)) next.delete(id)
  else next.add(id)

  return next
}

function describeTitle(findings, byAnswer) {
  const noun = findings.length === 1 ? 'finding' : 'findings'

  return `${countAnswered(byAnswer)} of ${findings.length} ${noun} answered`
}

function firstOpenIds(findings, isNarrowScreen) {
  if (isNarrowScreen) return new Set()

  return new Set(findings.slice(0, 1).map(finding => finding.id))
}

export function usePullRequestFindings(findings, { onShowFinding }) {
  const { isNarrowScreen } = useNarrowScreen()
  const [tab, setTab] = useState(TAB_ALL)
  const [openIds, setOpenIds] = useState(() => firstOpenIds(findings, isNarrowScreen))
  const byAnswer = countByAnswer(findings)
  const tabs = TABS.map(option => ({ ...option, count: findingsIn(findings, option).length }))
  const shown = findingsIn(
    findings,
    TABS.find(option => option.value === tab)
  )

  function openFinding(id) {
    if (isNarrowScreen) {
      onShowFinding(id)
      return
    }

    setOpenIds(ids => toggled(ids, id))
  }

  return {
    tab,
    selectTab: setTab,
    tabs,
    byAnswer,
    title: describeTitle(findings, byAnswer),
    shown,
    openIds,
    openFinding,
    isNarrowScreen,
  }
}

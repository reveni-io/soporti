import { useId, useState } from 'react'
import SegmentedControl from '../../../../common/SegmentedControl/SegmentedControl.jsx'
import {
  REVIEW_ANSWER_CLOSED_UNANSWERED,
  REVIEW_ANSWER_DECLINED,
  REVIEW_ANSWER_FIXED,
  REVIEW_ANSWER_STATES,
  REVIEW_ANSWER_UNANSWERED,
} from '../../../../constants.js'
import AnswerBar from '../AnswerBar/AnswerBar.jsx'
import AnswerMark from '../AnswerMark/AnswerMark.jsx'
import SeverityBadge from '../SeverityBadge/SeverityBadge.jsx'
import { ANSWER_LABELS, countAnswered, countByAnswer, describeFindingNews, describeLocation } from '../finding-text.js'
import { capitalize } from '../review-time.js'
import './PullRequestFindings.css'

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

export default function PullRequestFindings({ findings, now }) {
  const [tab, setTab] = useState(TAB_ALL)
  const titleId = useId()
  const byAnswer = countByAnswer(findings)
  const options = TABS.map(option => ({ ...option, count: findingsIn(findings, option).length }))
  const shown = findingsIn(
    findings,
    TABS.find(option => option.value === tab)
  )

  return (
    <section className="card pull-findings" aria-labelledby={titleId}>
      <div className="pull-findings__summary">
        <div className="pull-findings__line">
          <h2 id={titleId} className="pull-findings__title">
            {describeTitle(findings, byAnswer)}
          </h2>
          <SegmentedControl label="Filter the findings" options={options} value={tab} onChange={setTab} />
        </div>
        <AnswerBar byAnswer={byAnswer} />
      </div>
      <FindingList findings={shown} now={now} />
    </section>
  )
}

function FindingList({ findings, now }) {
  if (findings.length === 0) return <p className="pull-findings__empty">No finding in this tab.</p>

  return (
    <ul className="pull-findings__list">
      {findings.map(finding => (
        <FindingRow key={finding.id} finding={finding} now={now} />
      ))}
    </ul>
  )
}

function FindingRow({ finding, now }) {
  return (
    <li className="pull-findings__item">
      <span className="pull-findings__severity">
        <SeverityBadge severity={finding.severity}>{finding.severity}</SeverityBadge>
      </span>
      <div className="pull-findings__main">
        <h3 className="pull-findings__name">{finding.title}</h3>
        <p className="pull-findings__where">
          <span className="pull-findings__mono">{describeLocation(finding)}</span>
          {finding.category && <span>{capitalize(finding.category)}</span>}
        </p>
        <FindingNews news={describeFindingNews(finding, now)} />
      </div>
      <span className="pull-findings__state">
        <AnswerMark state={finding.state} />
        {ANSWER_LABELS[finding.state]}
      </span>
    </li>
  )
}

function FindingNews({ news }) {
  const { quote, note } = news

  if (!quote && !note) return null

  return (
    <p className="pull-findings__news">
      {quote && <q className="pull-findings__quote">{quote}</q>}
      {quote && note && ' '}
      {note && <NewsNote note={note} />}
    </p>
  )
}

function NewsNote({ note }) {
  return (
    <span className={note.isWarning ? 'pull-findings__warning' : undefined}>
      {note.text}
      {note.sha && (
        <>
          {' '}
          <span className="pull-findings__mono">{note.sha}</span>
        </>
      )}
    </span>
  )
}

import { useId } from 'react'
import SegmentedControl from '../../../../common/SegmentedControl/SegmentedControl.jsx'
import AnswerBar from '../AnswerBar/AnswerBar.jsx'
import AnswerMark from '../AnswerMark/AnswerMark.jsx'
import SeverityBadge from '../SeverityBadge/SeverityBadge.jsx'
import { ANSWER_LABELS, describeFindingNews, describeLocation } from '../finding-text.js'
import { usePullRequestFindings } from '../hooks/usePullRequestFindings/usePullRequestFindings.js'
import { capitalize } from '../review-time.js'
import './PullRequestFindings.css'

export default function PullRequestFindings({ findings, now }) {
  const { tab, selectTab, tabs, byAnswer, title, shown } = usePullRequestFindings(findings)
  const titleId = useId()

  return (
    <section className="card pull-request-findings" aria-labelledby={titleId}>
      <div className="pull-request-findings__summary">
        <div className="pull-request-findings__line">
          <h2 id={titleId} className="pull-request-findings__title">
            {title}
          </h2>
          <SegmentedControl label="Filter the findings" options={tabs} value={tab} onChange={selectTab} />
        </div>
        <AnswerBar byAnswer={byAnswer} />
      </div>
      <FindingList findings={shown} now={now} />
    </section>
  )
}

function FindingList({ findings, now }) {
  if (findings.length === 0) return <p className="pull-request-findings__empty">No finding in this tab.</p>

  return (
    <ul className="pull-request-findings__list">
      {findings.map(finding => (
        <FindingRow key={finding.id} finding={finding} now={now} />
      ))}
    </ul>
  )
}

function FindingRow({ finding, now }) {
  return (
    <li className="pull-request-findings__item">
      <span className="pull-request-findings__severity">
        <SeverityBadge severity={finding.severity}>{finding.severity}</SeverityBadge>
      </span>
      <div className="pull-request-findings__main">
        <h3 className="pull-request-findings__name">{finding.title}</h3>
        <p className="pull-request-findings__where">
          <span className="pull-request-findings__mono">{describeLocation(finding)}</span>
          {finding.category && <span>{capitalize(finding.category)}</span>}
        </p>
        <FindingNews news={describeFindingNews(finding, now)} />
      </div>
      <span className="pull-request-findings__state">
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
    <p className="pull-request-findings__news">
      {quote && <q className="pull-request-findings__quote">{quote}</q>}
      {quote && note && ' '}
      {note && <NewsNote note={note} />}
    </p>
  )
}

function NewsNote({ note }) {
  return (
    <span className={note.isWarning ? 'pull-request-findings__warning' : undefined}>
      {note.text}
      {note.sha && (
        <>
          {' '}
          <span className="pull-request-findings__mono">{note.sha}</span>
        </>
      )}
    </span>
  )
}

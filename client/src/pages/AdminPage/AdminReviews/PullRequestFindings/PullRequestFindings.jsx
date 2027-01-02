import { useId } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import SegmentedControl from '../../../../common/SegmentedControl/SegmentedControl.jsx'
import AnswerBar from '../AnswerBar/AnswerBar.jsx'
import AnswerMark from '../AnswerMark/AnswerMark.jsx'
import FindingDetail from '../FindingDetail/FindingDetail.jsx'
import SeverityBadge from '../SeverityBadge/SeverityBadge.jsx'
import { ANSWER_LABELS, describeFindingNews, describeLocation } from '../finding-text.js'
import { usePullRequestFindings } from '../hooks/usePullRequestFindings/usePullRequestFindings.js'
import { capitalize } from '../review-time.js'
import './PullRequestFindings.css'

const CHEVRON_SIZE = 16
const DESCRIBING_PARTS = ['severity', 'where', 'news', 'state']

export default function PullRequestFindings({ findings, pullRequest, now }) {
  const { tab, selectTab, tabs, byAnswer, title, shown, openIds, toggleFinding } = usePullRequestFindings(findings)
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
      <FindingList findings={shown} pullRequest={pullRequest} now={now} openIds={openIds} onToggle={toggleFinding} />
    </section>
  )
}

function FindingList({ findings, pullRequest, now, openIds, onToggle }) {
  if (findings.length === 0) return <p className="pull-request-findings__empty">No finding in this tab.</p>

  return (
    <ul className="pull-request-findings__list">
      {findings.map(finding => (
        <FindingRow
          key={finding.id}
          finding={finding}
          pullRequest={pullRequest}
          now={now}
          isOpen={openIds.has(finding.id)}
          onToggle={() => onToggle(finding.id)}
        />
      ))}
    </ul>
  )
}

function FindingRow({ finding, pullRequest, now, isOpen, onToggle }) {
  const rowId = useId()
  const partId = part => `${rowId}-${part}`

  return (
    <li className="pull-request-findings__item">
      <h3 className="pull-request-findings__heading">
        <button
          type="button"
          className="pull-request-findings__head"
          aria-labelledby={partId('title')}
          aria-describedby={DESCRIBING_PARTS.map(partId).join(' ')}
          aria-expanded={isOpen}
          aria-controls={isOpen ? partId('detail') : undefined}
          onClick={onToggle}
        >
          <span id={partId('severity')} className="pull-request-findings__severity">
            <SeverityBadge severity={finding.severity}>{finding.severity}</SeverityBadge>
          </span>
          <span className="pull-request-findings__main">
            <span id={partId('title')} className="pull-request-findings__name">
              {finding.title}
            </span>
            <span id={partId('where')} className="pull-request-findings__where">
              <span className="pull-request-findings__mono">{describeLocation(finding)}</span>{' '}
              {finding.category && <span>{capitalize(finding.category)}</span>}
            </span>
            <FindingNews id={partId('news')} news={describeFindingNews(finding, now)} />
          </span>
          <span id={partId('state')} className="pull-request-findings__state">
            <AnswerMark state={finding.state} />
            {ANSWER_LABELS[finding.state]}
          </span>
          <Icon name="chevron-down" size={CHEVRON_SIZE} className="pull-request-findings__chevron" />
        </button>
      </h3>
      {isOpen && <FindingDetail id={partId('detail')} finding={finding} pullRequest={pullRequest} now={now} />}
    </li>
  )
}

function FindingNews({ id, news }) {
  const { quote, note } = news

  if (!quote && !note) return null

  return (
    <span id={id} className="pull-request-findings__news">
      {quote && <q className="pull-request-findings__quote">{quote}</q>}
      {quote && note && ' '}
      {note && <NewsNote note={note} />}
    </span>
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

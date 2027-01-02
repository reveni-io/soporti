import { useEffect, useId, useRef } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import AnswerMark from '../AnswerMark/AnswerMark.jsx'
import FindingDetail from '../FindingDetail/FindingDetail.jsx'
import SeverityBadge from '../SeverityBadge/SeverityBadge.jsx'
import { ANSWER_LABELS, describeLocation } from '../finding-text.js'
import { pullRequestName } from '../review-text.js'
import { capitalize } from '../review-time.js'
import './FindingScreen.css'

const BACK_ICON_SIZE = 20

export default function FindingScreen({ finding, position, total, pullRequest, now, onBack }) {
  const screenRef = useRef(null)
  const titleRef = useRef(null)
  const titleId = useId()
  const name = pullRequestName(pullRequest)

  useEffect(() => {
    screenRef.current.scrollIntoView({ block: 'start' })
    titleRef.current.focus({ preventScroll: true })
  }, [finding.id])

  return (
    <article ref={screenRef} className="finding-screen" aria-labelledby={titleId}>
      <div className="finding-screen__bar">
        <button
          type="button"
          className="finding-screen__back page-back"
          aria-label={`Back to ${name}`}
          onClick={onBack}
        >
          <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
          <span className="page-back__label">&larr; {name}</span>
        </button>
        <span className="finding-screen__position">
          Finding {position} of {total}
        </span>
      </div>
      <header className="finding-screen__head">
        <p className="finding-screen__line">
          <SeverityBadge severity={finding.severity}>{finding.severity}</SeverityBadge>
          <span className="finding-screen__state">
            <AnswerMark state={finding.state} />
            {ANSWER_LABELS[finding.state]}
          </span>
        </p>
        <h1 ref={titleRef} id={titleId} className="finding-screen__title" tabIndex={-1}>
          {finding.title}
        </h1>
        <p className="finding-screen__where">
          <span className="finding-screen__mono">{describeLocation(finding)}</span>{' '}
          {finding.category && <span>{capitalize(finding.category)}</span>}
        </p>
      </header>
      <FindingDetail finding={finding} pullRequest={pullRequest} now={now} />
    </article>
  )
}

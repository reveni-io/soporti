import { useId } from 'react'
import SeverityBadge from '../SeverityBadge/SeverityBadge.jsx'
import { describeLocation } from '../finding-text.js'
import { describeRecoveredTextFindings, describeTextOnlyTitle, describeTextOnlyWhere } from '../pull-request-text.js'
import './TextOnlyFindings.css'

export default function TextOnlyFindings({ findings, recoveredCount, hasThreaded }) {
  const titleId = useId()
  const count = findings.length + recoveredCount

  if (count === 0) return null

  return (
    <section className="card text-only-findings" aria-labelledby={titleId}>
      <h2 id={titleId} className="text-only-findings__title">
        {describeTextOnlyTitle(count, hasThreaded)}
      </h2>
      <p className="text-only-findings__note">GitHub has no thread for these, so nobody can answer them one by one.</p>
      {recoveredCount > 0 && (
        <p className="text-only-findings__note">{describeRecoveredTextFindings(recoveredCount)}</p>
      )}
      {findings.length > 0 && (
        <ul className="text-only-findings__list">
          {findings.map(finding => (
            <TextOnlyFinding key={finding.id} finding={finding} />
          ))}
        </ul>
      )}
    </section>
  )
}

function TextOnlyFinding({ finding }) {
  const where = describeTextOnlyWhere(finding)

  return (
    <li className="text-only-findings__item">
      <span className="text-only-findings__severity">
        <SeverityBadge severity={finding.severity}>{finding.severity}</SeverityBadge>
      </span>
      <span className="text-only-findings__main">
        <span className="text-only-findings__name">{finding.title}</span>
        <span className="text-only-findings__where">
          <span className="text-only-findings__mono">{describeLocation(finding)}</span> {where && <span>{where}</span>}
        </span>
      </span>
    </li>
  )
}

import { useId } from 'react'
import SeverityBadge from '../SeverityBadge/SeverityBadge.jsx'
import { describeDiscardReason, describeFindingPlace, describeInFavour } from '../review-result-text.js'
import './ReviewDiscarded.css'

const DISCARDED_COLUMNS = ['Finding', 'Why it was discarded', 'In favour']
const UNCHECKED_COLUMNS = ['Finding', 'Severity']

export default function ReviewDiscarded({ result }) {
  const { discarded, unchecked } = result

  if (discarded.length === 0 && unchecked.length === 0) return null

  return (
    <>
      {discarded.length > 0 && (
        <FindingsSection
          title="Discarded before posting"
          note="What Soporti thought it saw, and why it said nothing."
          columns={DISCARDED_COLUMNS}
        >
          {discarded.map(finding => (
            <tr key={finding.id}>
              <FindingCell finding={finding} />
              <td>{describeDiscardReason(finding)}</td>
              <td className="review-discarded__muted">
                {describeInFavour(finding)}
                {finding.voters > 0 && <span className="review-discarded__favour-label"> in favour</span>}
              </td>
            </tr>
          ))}
        </FindingsSection>
      )}
      {unchecked.length > 0 && (
        <FindingsSection
          title="Not checked"
          note="There were more findings than checks, so these were left out without being checked."
          columns={UNCHECKED_COLUMNS}
        >
          {unchecked.map(finding => (
            <tr key={finding.id}>
              <FindingCell finding={finding} />
              <td>
                <SeverityBadge severity={finding.severity}>{finding.severity}</SeverityBadge>
              </td>
            </tr>
          ))}
        </FindingsSection>
      )}
    </>
  )
}

function FindingsSection({ title, note, columns, children }) {
  const titleId = useId()

  return (
    <section className="card review-discarded" aria-labelledby={titleId}>
      <div className="review-discarded__head">
        <h2 id={titleId} className="review-discarded__title">
          {title}
        </h2>
        <p className="review-discarded__muted">{note}</p>
      </div>
      <div className="admin__table-wrap">
        <table className="admin__table review-discarded__table" aria-labelledby={titleId}>
          <thead>
            <tr>
              {columns.map(column => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </section>
  )
}

function FindingCell({ finding }) {
  const place = describeFindingPlace(finding)

  return (
    <th scope="row" className="review-discarded__finding">
      <span className="review-discarded__name">{finding.title}</span>
      <span className="review-discarded__place">
        <span className="review-discarded__location">{place.location}</span>
        <span>{place.lens}</span>
      </span>
    </th>
  )
}

import ReviewMark from '../ReviewMark/ReviewMark.jsx'
import { REVIEW_MARK_LIVE, REVIEW_STATUS_DONE } from '../../../../constants.js'
import {
  describeFinishedPassRows,
  describeFound,
  describeNoPasses,
  describePassRows,
  describePassesDone,
  passesOf,
} from '../review-page-text.js'
import './ReviewPasses.css'

const TITLE_ID = 'review-passes-title'

export default function ReviewPasses({ review, now }) {
  const passes = passesOf(review)

  if (passes.length === 0) {
    return (
      <section className="card review-passes review-passes--empty">
        <p className="review-passes__muted">{describeNoPasses(review)}</p>
      </section>
    )
  }
  if (review.status === REVIEW_STATUS_DONE) return <FinishedPasses review={review} />

  return (
    <section className="card review-passes" aria-labelledby={TITLE_ID}>
      <div className="review-passes__head">
        <h2 id={TITLE_ID} className="review-passes__title">
          {describePassesDone(passes)}
        </h2>
        <p className="review-passes__muted">{describeFound(review)}</p>
      </div>
      <div className="review-passes__scroll">
        <table className="review-passes__table">
          <thead>
            <tr>
              <th scope="col">Pass</th>
              <th scope="col">Looks at</th>
              <th scope="col">Status</th>
              <th scope="col" className="review-passes__number">
                Found
              </th>
            </tr>
          </thead>
          <tbody>
            {describePassRows(review, now).map(row => (
              <tr key={row.key}>
                <PassNameCells row={row} />
                <td>
                  <PassStatus status={row.status} />
                </td>
                <td className="review-passes__number">
                  <PassCount count={row.found} label="found" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function FinishedPasses({ review }) {
  const rows = describeFinishedPassRows(review)
  const hasPosted = rows.some(row => row.posted != null)

  return (
    <section className="card review-passes" aria-labelledby={TITLE_ID}>
      <div className="review-passes__head">
        <h2 id={TITLE_ID} className="review-passes__title">
          Passes
        </h2>
      </div>
      <div className="review-passes__scroll">
        <table className="review-passes__table review-passes__table--finished" aria-labelledby={TITLE_ID}>
          <thead>
            <tr>
              <th scope="col">Pass</th>
              <th scope="col">Looked at</th>
              <th scope="col">Took</th>
              <th scope="col" className="review-passes__number">
                Proposed
              </th>
              {hasPosted && (
                <th scope="col" className="review-passes__number">
                  Posted
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.key}>
                <PassNameCells row={row} />
                <td>{row.took}</td>
                <td className="review-passes__number">
                  <PassCount count={row.proposed} label="proposed" />
                </td>
                {hasPosted && (
                  <td className="review-passes__number">
                    <PassCount count={row.posted} label="posted" />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function PassNameCells({ row }) {
  return (
    <>
      <th scope="row" className="review-passes__name">
        {row.name}
      </th>
      <td className="review-passes__muted">
        <PassTarget target={row.target} />
      </td>
    </>
  )
}

function PassTarget({ target }) {
  if (target.folders.length === 0) return target.text

  return (
    <>
      {target.folders.map((folder, index) => (
        <span key={folder}>
          {index > 0 && ' and '}
          <span className="review-passes__mono">{folder}</span>
        </span>
      ))}
      , {target.text}
    </>
  )
}

function PassCount({ count, label }) {
  if (count == null) return null

  return (
    <>
      {count}
      <span className="review-passes__found-label"> {label}</span>
    </>
  )
}

function PassStatus({ status }) {
  const className = status.isMuted ? 'review-passes__status review-passes__muted' : 'review-passes__status'

  return (
    <span className={className}>
      {status.isLive && <ReviewMark look={REVIEW_MARK_LIVE} />}
      {status.text}
    </span>
  )
}

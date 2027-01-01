import ReviewMark from '../ReviewMark/ReviewMark.jsx'
import { REVIEW_MARK_LIVE } from '../../../../constants.js'
import { describeFound, describeNoPasses, describePassRows, describePassesDone, passesOf } from '../review-page-text.js'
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
                <th scope="row" className="review-passes__name">
                  {row.name}
                </th>
                <td className="review-passes__muted">
                  <PassTarget target={row.target} />
                </td>
                <td>
                  <PassStatus status={row.status} />
                </td>
                <td className="review-passes__number">
                  <PassFound found={row.found} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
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

function PassFound({ found }) {
  if (found == null) return null

  return (
    <>
      {found}
      <span className="review-passes__found-label"> found</span>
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

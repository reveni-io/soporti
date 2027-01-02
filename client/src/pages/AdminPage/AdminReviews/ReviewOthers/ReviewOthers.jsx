import { Fragment } from 'react'
import { describeOthers, listBusy } from '../review-facts-text.js'
import { pullRequestName } from '../review-text.js'
import './ReviewOthers.css'

const TITLE_ID = 'review-others-title'

export default function ReviewOthers({ review, activity, now }) {
  const others = describeOthers(review, { activity, now })

  if (others.waiting.length === 0) return null

  return (
    <section className="card review-others" aria-labelledby={TITLE_ID}>
      <h2 id={TITLE_ID} className="review-others__title">
        {others.title}
      </h2>
      <p className="review-others__muted">
        {others.concurrency}
        {others.busyLead && <Busy lead={others.busyLead} jobs={others.busy} />}
      </p>
      <ol className="review-others__list" aria-labelledby={TITLE_ID}>
        {others.waiting.map(job => (
          <li key={job.jobId} className="review-others__row">
            <span className="review-others__place">{job.position}</span>
            <span className="review-others__name">{pullRequestName(job)}</span>
            <span className="review-others__muted">{job.wait}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Busy({ lead, jobs }) {
  return (
    <>
      {` ${lead} `}
      {listBusy(jobs).map((part, index) => (
        <Fragment key={index}>
          {part.isQuestion && 'a question on '}
          <span className={part.type === 'element' ? 'review-others__mono' : undefined}>{part.value}</span>
        </Fragment>
      ))}
      .
    </>
  )
}

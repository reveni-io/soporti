import { describeFacts } from '../review-facts-text.js'
import './ReviewFacts.css'

const TITLE_ID = 'review-facts-title'

export default function ReviewFacts({ review, now }) {
  return (
    <section className="card review-facts" aria-labelledby={TITLE_ID}>
      <h2 id={TITLE_ID} className="review-facts__title">
        This review
      </h2>
      <dl className="review-facts__list">
        {describeFacts(review, now).map(fact => (
          <div key={fact.label} className="review-facts__row">
            <dt className="review-facts__label">{fact.label}</dt>
            <dd className={fact.isMono ? 'review-facts__value review-facts__value--mono' : 'review-facts__value'}>
              {fact.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

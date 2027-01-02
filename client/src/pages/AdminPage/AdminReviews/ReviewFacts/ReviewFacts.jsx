import { useId } from 'react'
import './ReviewFacts.css'

export default function ReviewFacts({ title, facts }) {
  const titleId = useId()

  return (
    <section className="card review-facts" aria-labelledby={titleId}>
      <h2 id={titleId} className="review-facts__title">
        {title}
      </h2>
      <dl className="review-facts__list">
        {facts.map(fact => (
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

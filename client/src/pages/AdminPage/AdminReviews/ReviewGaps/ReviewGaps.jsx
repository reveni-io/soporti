import { useId } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import './ReviewGaps.css'

const ICON_SIZE = 18

export default function ReviewGaps({ gaps, canReviewAgain, isSending, onReviewAgain }) {
  const titleId = useId()

  return (
    <section className="card review-gaps" aria-labelledby={titleId}>
      <h2 id={titleId} className="review-gaps__title">
        <Icon name="alert" size={ICON_SIZE} className="review-gaps__icon" />
        {gaps.title}
      </h2>
      <ul className="review-gaps__list">
        {gaps.items.map(item => (
          <li key={item.key}>
            {item.parts.map((part, index) => (
              <span key={index} className={part.isMono ? 'review-gaps__mono' : undefined}>
                {part.text}
              </span>
            ))}
          </li>
        ))}
      </ul>
      {canReviewAgain && (
        <button
          type="button"
          className="btn btn--secondary review-gaps__again"
          disabled={isSending}
          onClick={onReviewAgain}
        >
          Review again
        </button>
      )}
    </section>
  )
}

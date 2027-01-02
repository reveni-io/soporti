import { passesOf } from '../review-page-text.js'
import { describeNotKept, describeResultTiles } from '../review-result-text.js'
import './ReviewResult.css'

export default function ReviewResult({ review }) {
  const { result } = review

  if (!result.isKept) return <p className="note review-result__note">{describeNotKept(result)}</p>

  return (
    <section className="card review-result" aria-label="From proposed to posted">
      <ul className="review-result__tiles">
        {describeResultTiles(result, passesOf(review).length).map(tile => (
          <li key={tile.key} className="review-result__tile">
            <span className="review-result__label">{tile.label}</span>
            <span className="review-result__value">{tile.value}</span>
            <span className="review-result__hint">{tile.hint}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

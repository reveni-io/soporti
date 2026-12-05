import WrappedCard from '../WrappedCard/WrappedCard.jsx'
import BarList from '../BarList/BarList.jsx'
import RollingNumber from '../RollingNumber/RollingNumber.jsx'
import { stepStyle } from '../wrapped-motion.js'
import './ReviewsCard.css'

const PERCENT = 100
const FIRST_BAR_STEP = 4

export default function ReviewsCard({ wrapped, tone }) {
  const { reviews } = wrapped
  const items = reviews.topRepos.map(repo => ({ label: repo.repo, value: repo.prs }))
  const leader = reviews.topRepos[0]
  const leaderShare = Math.round((leader.prs / reviews.prs) * PERCENT)
  const factStep = FIRST_BAR_STEP + items.length + 1

  return (
    <WrappedCard tone={tone} label="Pull request reviews" className="reviews-card" decor={<ReviewsDecor />}>
      <p className="wrapped-card__hero reviews-card__prs wrapped-pop" style={stepStyle(1)}>
        <RollingNumber value={reviews.prs} step={1} />
      </p>
      <p className="wrapped-card__lead reviews-card__lead wrapped-rise" style={stepStyle(2)}>
        PRs reviewed across {reviews.repos} repos. A new review on every push.
      </p>

      <div className="reviews-card__repos">
        <BarList items={items} label="PRs reviewed by repo" startStep={FIRST_BAR_STEP} isMono />
        <p className="wrapped-card__note reviews-card__share wrapped-rise" style={stepStyle(factStep - 1)}>
          {leader.repo} alone holds {leaderShare}% of the reviewed PRs.
        </p>
      </div>

      <div className="wrapped-card__bottom">
        <ReviewFact label="Most reviewed" step={factStep} isDark>
          <strong>
            {reviews.mostReviewed.repo}#{reviews.mostReviewed.number}
          </strong>{' '}
          got {reviews.mostReviewed.reviews} reviews, the most of any PR. {reviews.mostReviewed.repo} averages about{' '}
          {reviews.mostReviewed.repoReviewsPerPr} per PR.
        </ReviewFact>
        <ReviewFact label="Fastest start" step={factStep + 1}>
          <strong>{reviews.newcomer.repo}</strong> had {reviews.newcomer.prs} PRs reviewed in its first{' '}
          {reviews.newcomer.days} days.
        </ReviewFact>
      </div>
    </WrappedCard>
  )
}

function ReviewFact({ label, step, isDark = false, children }) {
  return (
    <div
      className={`reviews-card__fact wrapped-rise${isDark ? ' reviews-card__fact--dark' : ''}`}
      style={stepStyle(step)}
    >
      <span className="reviews-card__fact-label">{label}</span>
      <p className="reviews-card__fact-text">{children}</p>
    </div>
  )
}

function ReviewsDecor() {
  return <span className="reviews-card__orbit" />
}

import { formatCount } from '../format.js'
import './ActivityChart.css'

const FULL_PERCENT = 100
const LOCALE = 'en-US'
const UTC = 'UTC'

const BUCKETS = {
  hour: { unit: 'hour', format: { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } },
  day: { unit: 'day', format: { month: 'short', day: 'numeric', timeZone: UTC } },
  week: { unit: 'week', prefix: 'Week of ', format: { month: 'short', day: 'numeric', timeZone: UTC } },
}

function formatBucket(iso, bucket) {
  const { prefix = '', format } = BUCKETS[bucket]

  return `${prefix}${new Date(iso).toLocaleString(LOCALE, format)}`
}

export default function ActivityChart({ activity }) {
  if (!activity) return <p className="admin__muted">The activity chart is unavailable right now.</p>

  const { bucket, series } = activity
  const peak = Math.max(0, ...series.map(point => point.conversations))

  if (peak === 0) return <p className="admin__muted">No conversations in this range yet.</p>

  const total = series.reduce((sum, point) => sum + point.conversations, 0)
  const summary = `${formatCount(total)} conversations, at most ${formatCount(peak)} in one ${BUCKETS[bucket].unit}`

  return (
    <figure className="activity-chart">
      <div className="activity-chart__plot" role="img" aria-label={summary}>
        <span className="activity-chart__peak" aria-hidden="true">
          {formatCount(peak)}
        </span>
        <ol className="activity-chart__bars" aria-hidden="true">
          {series.map(point => (
            <li
              key={point.bucket}
              className="activity-chart__bar"
              data-tip={`${formatBucket(point.bucket, bucket)} · ${formatCount(point.conversations)}`}
            >
              <span
                className="activity-chart__fill"
                style={{ height: `${(point.conversations / peak) * FULL_PERCENT}%` }}
              />
            </li>
          ))}
        </ol>
      </div>
      <figcaption className="activity-chart__axis">
        <span>{formatBucket(series[0].bucket, bucket)}</span>
        <span>{formatBucket(series.at(-1).bucket, bucket)}</span>
      </figcaption>
    </figure>
  )
}

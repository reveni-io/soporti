import Icon from '../../../../../common/Icon/Icon.jsx'
import { formatMoment } from '../../run-times.js'
import './ScheduleRuns.css'

const ICON_SIZE = 16
const ANSWER_FALLBACK = 'Answer saved'

export default function ScheduleRuns({ runs, loading, error, isRunning, timezone, onOpen }) {
  return (
    <section className="schedule-card schedule-runs" aria-labelledby="schedule-runs-title">
      <div className="schedule-runs__header">
        <h3 id="schedule-runs-title" className="schedule-card__title">
          <Icon name="refresh" size={ICON_SIZE} />
          Runs
        </h3>
        <span className="schedule-runs__hint">each one is a conversation in your sidebar</span>
      </div>
      {isRunning && (
        <div className="schedule-runs__running" role="status">
          <span className="schedule-runs__spinner" aria-hidden="true" />
          <span className="schedule-runs__text">
            <span className="schedule-runs__excerpt">Running now…</span>
            <span className="schedule-runs__when">You can leave this page: the answer lands in your sidebar.</span>
          </span>
        </div>
      )}
      <RunList runs={runs} loading={loading} error={error} isRunning={isRunning} timezone={timezone} onOpen={onOpen} />
    </section>
  )
}

function RunList({ runs, loading, error, isRunning, timezone, onOpen }) {
  if (loading) return <p className="schedule-runs__status">Loading runs…</p>
  if (error) return <p className="alert alert--error">{error}</p>
  if (runs.length === 0 && isRunning) return null
  if (runs.length === 0) {
    return <p className="schedule-runs__status">No runs yet. Run it now to see what the answer looks like.</p>
  }

  return (
    <ul className="schedule-runs__list">
      {runs.map(run => (
        <li key={run.id}>
          <button type="button" className="schedule-runs__item" onClick={() => onOpen(run.id)}>
            <span className="schedule-runs__ok" aria-hidden="true">
              <Icon name="check" size={ICON_SIZE} />
            </span>
            <span className="schedule-runs__text">
              <span className="schedule-runs__excerpt">{run.excerpt ?? ANSWER_FALLBACK}</span>
              <span className="schedule-runs__when">{formatMoment(run.createdAt, { timezone })}</span>
            </span>
            <span className="schedule-runs__open">Open</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

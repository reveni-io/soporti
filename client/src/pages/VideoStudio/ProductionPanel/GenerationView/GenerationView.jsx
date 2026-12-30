import PhaseStepper from '../PhaseStepper/PhaseStepper.jsx'
import ContactSheets from '../ContactSheets/ContactSheets.jsx'
import './GenerationView.css'

const CLOCK_OPTIONS = { hour: '2-digit', minute: '2-digit' }

export default function GenerationView({ video, version, isLatest, token, onLogout, busy, actions }) {
  return (
    <div className="generation-view">
      <PhaseStepper phase={version.phase} />
      {version.step && <p className="generation-view__step">{version.step}</p>}
      <div className="generation-view__follow">
        <p className="note generation-view__note">
          You can close this page: Soporti messages you on Slack when it is ready.
        </p>
        {isLatest && (
          <button type="button" className="btn btn--secondary" disabled={busy} onClick={actions.cancel}>
            Cancel
          </button>
        )}
      </div>

      <ContactSheets videoId={video.id} frames={version.frames} token={token} onLogout={onLogout} />
      <EventLog events={version.events} />
    </div>
  )
}

function EventLog({ events }) {
  if (events.length === 0) return null

  return (
    <ol className="generation-view__events" aria-label="Notes">
      {events.map(event => (
        <li key={`${event.at}-${event.text}`} className="generation-view__event">
          <time className="generation-view__event-time" dateTime={event.at}>
            {new Date(event.at).toLocaleTimeString([], CLOCK_OPTIONS)}
          </time>
          <span>{event.text}</span>
        </li>
      ))}
    </ol>
  )
}

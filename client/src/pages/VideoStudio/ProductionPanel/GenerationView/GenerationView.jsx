import PhaseStepper from '../PhaseStepper/PhaseStepper.jsx'
import ContactSheets from '../ContactSheets/ContactSheets.jsx'
import ProgressBar from '../../../../common/ProgressBar/ProgressBar.jsx'
import { describeEta } from '../../../../common/VideoStatusBadge/describe-eta.js'
import { VERSION_PHASES } from '../../version-state.js'
import './GenerationView.css'

const CLOCK_OPTIONS = { hour: '2-digit', minute: '2-digit' }

export default function GenerationView({ video, version, token, onLogout }) {
  const eta = describeEta(version.etaSeconds)
  const hasVoice = version.phase === VERSION_PHASES.VOICE || version.hasVoiceover === true

  return (
    <div className="generation-view">
      <div className="generation-view__head">
        <div className="generation-view__heading">
          <h2 className="generation-view__title">{version.step ?? `Making version ${version.version}`}</h2>
          <p className="generation-view__lead">You can leave this page. Soporti tells you when the video is ready.</p>
        </div>
        {eta && <p className="generation-view__eta">{eta}</p>}
      </div>
      {version.progress != null && <ProgressBar value={version.progress} label="Video progress" />}
      <PhaseStepper phase={version.phase} hasVoice={hasVoice} />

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

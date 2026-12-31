import Icon from '../../../../common/Icon/Icon.jsx'
import { formatTimecode } from '../../format-timecode.js'
import './InstantChips.css'

export default function InstantChips({ instants, label, onRemove }) {
  return (
    <ul className="instant-chips" aria-label={label}>
      {instants.map((instant, index) => (
        <li key={`${instant.version}-${instant.second}-${index}`} className="chip instant-chips__chip">
          <span className="instant-chips__time">{formatTimecode(instant.second)}</span>
          {instant.scene && <span className="instant-chips__scene">{instant.scene.title}</span>}
          {onRemove && (
            <button
              type="button"
              className="instant-chips__remove"
              aria-label={`Remove the instant at ${formatTimecode(instant.second)} of version ${instant.version}`}
              onClick={() => onRemove(instant)}
            >
              <Icon name="close" />
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

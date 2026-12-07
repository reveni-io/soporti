import { useState } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import IntegrationIcon from '../../../../common/IntegrationIcon/IntegrationIcon.jsx'
import { YOLO_SOURCE } from '../../../../constants.js'
import { sourceName } from '../../source-summary.js'
import SourcesSheet from '../../SourcesSheet/SourcesSheet.jsx'
import './SourcesField.css'

const INTEGRATION_PREFIX = 'integration:'
const YOLO_LABEL = 'YOLO · the agent picks'
const CHIP_ICON_SIZE = 12

function sourceLabel(source, integrations) {
  if (source === YOLO_SOURCE) return YOLO_LABEL

  return sourceName(source, integrations)
}

function SourceIcon({ source }) {
  if (source === YOLO_SOURCE) return <Icon name="zap" size={CHIP_ICON_SIZE} />
  if (source.startsWith(INTEGRATION_PREFIX)) {
    return <IntegrationIcon id={source.slice(INTEGRATION_PREFIX.length)} size={CHIP_ICON_SIZE} />
  }

  return <Icon name="code" size={CHIP_ICON_SIZE} />
}

export default function SourcesField({
  sources,
  profile,
  onToggleSource,
  onSelectProfile,
  integrations,
  repos,
  isReadOnly = false,
}) {
  const [isPickerOpen, setIsPickerOpen] = useState(false)

  return (
    <div className="sources-field">
      {sources.length > 0 && (
        <ul className="sources-field__chips" aria-label="Selected sources">
          {sources.map(source => (
            <li key={source} className="chip chip--pill sources-field__chip">
              <SourceIcon source={source} />
              {sourceLabel(source, integrations)}
              {!isReadOnly && (
                <button
                  type="button"
                  className="sources-field__remove"
                  aria-label={`Remove ${sourceLabel(source, integrations)}`}
                  onClick={() => onToggleSource(source)}
                >
                  <Icon name="close" size={CHIP_ICON_SIZE} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {sources.length === 0 && (
        <p className="sources-field__empty">Pick at least one source, or YOLO to let the agent choose.</p>
      )}
      {!isReadOnly && (
        <button
          type="button"
          className="btn btn--secondary btn--sm sources-field__add"
          onClick={() => setIsPickerOpen(true)}
        >
          <Icon name="plus" size={CHIP_ICON_SIZE} />
          {sources.length > 0 ? 'Change sources' : 'Add a source'}
        </button>
      )}
      {isPickerOpen && (
        <SourcesSheet
          selectedSources={sources}
          onToggleSource={onToggleSource}
          selectedProfile={profile}
          onSelectProfile={onSelectProfile}
          repos={repos}
          integrations={integrations}
          onClose={() => setIsPickerOpen(false)}
        />
      )}
    </div>
  )
}

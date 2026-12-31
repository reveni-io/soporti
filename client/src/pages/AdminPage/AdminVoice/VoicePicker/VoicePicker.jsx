import { useId } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { useVoiceCatalogue } from '../hooks/useVoiceCatalogue/useVoiceCatalogue.js'
import { useVoicePreview } from '../../../../hooks/useVoicePreview/useVoicePreview.js'
import { getVoicePreview } from '../../../../services/services.js'
import './VoicePicker.css'

const ICON_SIZE = 18
const EVERY_LANGUAGE = 'Every language'
const LANGUAGE_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Spanish' },
]
const LANGUAGE_NAMES = new Intl.DisplayNames(['en'], { type: 'language' })

function languageName(code) {
  try {
    return LANGUAGE_NAMES.of(code)
  } catch {
    return code
  }
}

function describeVoice(voice) {
  if (!voice.language) return voice.description || EVERY_LANGUAGE

  return [languageName(voice.language), voice.description].filter(Boolean).join('. ')
}

export default function VoicePicker({ token, provider, chosenId, filterByLanguage, onUse, onLogout }) {
  const catalogue = useVoiceCatalogue({ token, provider, onLogout })
  const preview = useVoicePreview({ load: voiceId => getVoicePreview(token, { provider, voiceId }), onLogout })
  const { saving, error, save } = useSaveField(onLogout)

  function handleUse(voice) {
    if (voice.id === chosenId) return
    save(() => onUse(voice))
  }

  return (
    <div className="voice-picker">
      <div className="voice-picker__filters">
        <label className="voice-picker__field voice-picker__field--search">
          <span className="voice-picker__label">Find a voice</span>
          <input
            className="input"
            type="search"
            placeholder="Name or description"
            value={catalogue.query}
            onChange={event => catalogue.setQuery(event.target.value)}
          />
        </label>
        {filterByLanguage && (
          <label className="voice-picker__field">
            <span className="voice-picker__label">Language</span>
            <select
              className="input input--select"
              value={catalogue.language}
              onChange={event => catalogue.setLanguage(event.target.value)}
            >
              {LANGUAGE_OPTIONS.map(option => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {error && <p className="alert alert--error">{error}</p>}
      {preview.error && <p className="alert alert--error">{preview.error}</p>}

      <VoiceList catalogue={catalogue} preview={preview} chosenId={chosenId} saving={saving} onUse={handleUse} />
    </div>
  )
}

function VoiceList({ catalogue, preview, chosenId, saving, onUse }) {
  if (catalogue.loading && catalogue.voices.length === 0) return <p className="admin__muted">Loading...</p>
  if (catalogue.error) return <p className="alert alert--error">{catalogue.error}</p>
  if (catalogue.voices.length === 0) {
    return (
      <p className="admin__muted" role="status">
        No voice matches. Try another word or language.
      </p>
    )
  }

  return (
    <>
      <ul className="voice-picker__list" aria-label="Voices">
        {catalogue.voices.map(voice => (
          <VoiceRow
            key={voice.id}
            voice={voice}
            isChosen={voice.id === chosenId}
            isPlaying={voice.id === preview.playingId || voice.id === preview.loadingId}
            saving={saving}
            onListen={preview.toggle}
            onUse={onUse}
          />
        ))}
      </ul>

      {catalogue.moreError && <p className="alert alert--error">{catalogue.moreError}</p>}

      {catalogue.nextCursor && (
        <button
          type="button"
          className="btn btn--secondary btn--sm voice-picker__more"
          onClick={catalogue.loadMore}
          disabled={catalogue.loadingMore}
        >
          {catalogue.loadingMore ? 'Loading...' : 'Show more voices'}
        </button>
      )}
    </>
  )
}

function VoiceRow({ voice, isChosen, isPlaying, saving, onListen, onUse }) {
  const nameId = useId()
  const listenLabel = `${isPlaying ? 'Stop' : 'Listen to'} ${voice.name}`

  return (
    <li className="voice-picker__row" aria-labelledby={nameId}>
      <button
        type="button"
        className="icon-btn"
        aria-label={listenLabel}
        title={listenLabel}
        onClick={() => onListen(voice.id)}
      >
        <Icon name={isPlaying ? 'pause' : 'play'} size={ICON_SIZE} />
      </button>
      <span className="voice-picker__about">
        <strong className="voice-picker__name" id={nameId}>
          {voice.name}
        </strong>
        <span className="voice-picker__description">{describeVoice(voice)}</span>
      </span>
      <button
        type="button"
        className="btn btn--secondary btn--sm voice-picker__use"
        aria-pressed={isChosen}
        disabled={saving}
        onClick={() => onUse(voice)}
      >
        {isChosen ? 'In use' : 'Use'}
      </button>
    </li>
  )
}

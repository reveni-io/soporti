import { useId } from 'react'
import Icon from '../../../common/Icon/Icon.jsx'
import SegmentedControl from './SegmentedControl/SegmentedControl.jsx'
import { AUDIENCE_OPTIONS, FORMAT_OPTIONS, LANGUAGE_OPTIONS, PACE_HINTS, PACE_OPTIONS } from '../brief-options.js'
import { VIDEO_MAX_DURATION_SECONDS, VIDEO_MIN_DURATION_SECONDS } from '../../../constants.js'
import './BriefOptions.css'

const FILL_ICON_SIZE = 14

function fillHint(isFilling, isFilledIn) {
  if (isFilling) return 'Reading what you wrote…'
  if (isFilledIn) return 'Filled in from what you wrote'

  return null
}

export default function BriefOptions({ fields, canSpeak, isFilling, isFilledIn, onChange }) {
  const headingId = useId()
  const hint = fillHint(isFilling, isFilledIn)

  return (
    <section className="card brief-options" aria-labelledby={headingId}>
      <div>
        <h2 id={headingId} className="brief-options__title">
          Options
        </h2>
        <p className="brief-options__fill" role="status">
          {hint && <Icon name="spark" size={FILL_ICON_SIZE} />}
          {hint}
        </p>
      </div>

      <FormatField value={fields.format} onChange={value => onChange('format', value)} />
      <LengthField value={fields.durationSeconds} onChange={value => onChange('durationSeconds', value)} />

      <div className="brief-options__row">
        <SelectField
          label="Who is it for?"
          options={AUDIENCE_OPTIONS}
          value={fields.audience}
          onChange={value => onChange('audience', value)}
        />
        <SelectField
          label="Language"
          options={LANGUAGE_OPTIONS}
          value={fields.language}
          onChange={value => onChange('language', value)}
        />
      </div>

      <SegmentedControl
        label="Pace"
        name="pace"
        options={PACE_OPTIONS}
        value={fields.pace}
        hint={PACE_HINTS[fields.pace]}
        onChange={value => onChange('pace', value)}
      />

      {canSpeak && <VoiceoverSwitch checked={fields.voiceover} onChange={value => onChange('voiceover', value)} />}
    </section>
  )
}

function VoiceoverSwitch({ checked, onChange }) {
  const labelId = useId()
  const hintId = useId()

  return (
    <label className="brief-options__switch">
      <input
        type="checkbox"
        role="switch"
        className="brief-options__switch-input"
        checked={checked}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        onChange={event => onChange(event.target.checked)}
      />
      <span className="brief-options__switch-track" aria-hidden="true" />
      <span className="brief-options__switch-text">
        <span id={labelId} className="brief-options__label">
          Voiceover
        </span>
        <span id={hintId} className="brief-options__hint">
          Soporti writes the script and reads it aloud. Subtitles included.
        </span>
      </span>
    </label>
  )
}

function FormatField({ value, onChange }) {
  return (
    <fieldset className="brief-options__field">
      <legend className="brief-options__label">Format</legend>
      <div className="brief-options__formats">
        {FORMAT_OPTIONS.map(option => (
          <label
            key={option.value}
            className={`brief-options__format${option.value === value ? ' brief-options__format--selected' : ''}`}
          >
            <input
              type="radio"
              className="brief-options__radio"
              name="format"
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span className={`brief-options__frame brief-options__frame--${option.name.toLowerCase()}`} />
            <span>
              <strong className="brief-options__format-name">{option.name}</strong> {option.value}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function LengthField({ value, onChange }) {
  const inputId = useId()

  function handleLengthChange(event) {
    onChange(Number(event.target.value))
  }

  return (
    <div className="brief-options__field">
      <div className="brief-options__length">
        <label className="brief-options__label" htmlFor={inputId}>
          Length
        </label>
        <output className="brief-options__seconds" htmlFor={inputId}>
          {value} s
        </output>
      </div>
      <input
        id={inputId}
        type="range"
        className="brief-options__range"
        min={VIDEO_MIN_DURATION_SECONDS}
        max={VIDEO_MAX_DURATION_SECONDS}
        step={1}
        value={value}
        onChange={handleLengthChange}
      />
      <div className="brief-options__bounds" aria-hidden="true">
        <span>{VIDEO_MIN_DURATION_SECONDS} s</span>
        <span>{VIDEO_MAX_DURATION_SECONDS} s</span>
      </div>
    </div>
  )
}

function SelectField({ label, options, value, onChange }) {
  return (
    <label className="brief-options__field brief-options__select">
      <span className="brief-options__label">{label}</span>
      <select className="input input--select" value={value} onChange={event => onChange(event.target.value)}>
        {options.map(option => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

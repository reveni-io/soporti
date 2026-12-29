import { SCHEDULE_WEEKLY } from '../../../../constants.js'
import ChipGroup from './ChipGroup/ChipGroup.jsx'
import OutputsInput from './OutputsInput/OutputsInput.jsx'
import PickedInput from './PickedInput/PickedInput.jsx'
import SourcesInput from './SourcesInput/SourcesInput.jsx'
import './BlockField.css'

const TRAILING_SPACE_RE = /\s$/
const REFERENCES_RE = /@[a-z0-9_]+\.[a-z0-9_]+/g
const AREA_ROWS = 5
const FIRST_DAY = 1
const MONTH_DAY_MAX = 28
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const WEEKDAY_OPTIONS = WEEKDAYS.map((name, index) => ({ value: index, name }))
const MONTH_DAY_OPTIONS = Array.from({ length: MONTH_DAY_MAX }, (_, index) => {
  return { value: index + FIRST_DAY, name: String(index + FIRST_DAY) }
})

function TextInput({ field, value, onChange }) {
  return (
    <input
      className="input"
      aria-label={field.label}
      value={value ?? ''}
      onChange={event => onChange(event.target.value)}
    />
  )
}

function TimeInput({ field, value, onChange }) {
  return (
    <input
      type="time"
      className="input"
      aria-label={field.label}
      value={value ?? ''}
      onChange={event => onChange(event.target.value)}
    />
  )
}

function AreaInput({ field, value, data, about, onChange }) {
  const text = value ?? ''
  const used = [...new Set(text.match(REFERENCES_RE))].filter(reference => about[reference])

  function handleInsert(reference) {
    const gap = text && !TRAILING_SPACE_RE.test(text) ? ' ' : ''

    onChange(`${text}${gap}${reference}`)
  }

  return (
    <>
      <textarea
        className="textarea"
        rows={AREA_ROWS}
        aria-label={field.label}
        value={text}
        onChange={event => onChange(event.target.value)}
      />
      {data.length > 0 && (
        <div className="block-field__row">
          <span className="block-field__help">Insert</span>
          {data.map(reference => (
            <button
              key={reference}
              type="button"
              className="block-field__data"
              title={about[reference]}
              onClick={() => handleInsert(reference)}
            >
              {reference}
            </button>
          ))}
        </div>
      )}
      {used.map(reference => (
        <p key={reference} className="block-field__help">
          <code>{reference}</code> is {about[reference]}.
        </p>
      ))}
    </>
  )
}

function PickInput({ field, value, onChange }) {
  const picked = value ?? field.options[0].value

  return <ChipGroup label={field.label} options={field.options} isOn={option => option === picked} onPick={onChange} />
}

function RefInput({ field, value, data, onChange }) {
  if (data.length === 0)
    return <p className="block-field__help">Join a block before this one to look at what it gives.</p>

  const options = data.map(reference => ({ value: reference, name: reference }))

  return <ChipGroup label={field.label} options={options} isOn={option => option === value} onPick={onChange} />
}

function DayInput({ field, value, values, onChange }) {
  const options = values.repeats === SCHEDULE_WEEKLY ? WEEKDAY_OPTIONS : MONTH_DAY_OPTIONS

  return (
    <select
      className="input"
      aria-label={field.label}
      value={value ?? FIRST_DAY}
      onChange={event => onChange(Number(event.target.value))}
    >
      {options.map(option => (
        <option key={option.value} value={option.value}>
          {option.name}
        </option>
      ))}
    </select>
  )
}

const FIELD_INPUTS = {
  text: TextInput,
  time: TimeInput,
  area: AreaInput,
  pick: PickInput,
  ref: RefInput,
  day: DayInput,
  view: PickedInput,
  bot: PickedInput,
  team: PickedInput,
  guard: PickedInput,
  sources: SourcesInput,
  outputs: OutputsInput,
}

export default function BlockField({ field, values, data, about = {}, token, onLogout, onChange }) {
  const FieldInput = FIELD_INPUTS[field.kind]

  if (field.shown && !field.shown(values)) return null

  function handleChange(value) {
    onChange(field.update ? field.update(values, value) : { ...values, [field.key]: value })
  }

  return (
    <div className="block-field">
      <span className="block-field__label">{field.label}</span>
      <FieldInput
        field={field}
        value={values[field.key]}
        values={values}
        data={data}
        about={about}
        token={token}
        onLogout={onLogout}
        onChange={handleChange}
      />
      {field.help && <p className="block-field__help">{field.help}</p>}
    </div>
  )
}

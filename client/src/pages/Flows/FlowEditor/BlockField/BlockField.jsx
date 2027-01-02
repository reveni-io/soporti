import {
  FLOW_AREA_FIELD,
  FLOW_BOT_FIELD,
  FLOW_DAY_FIELD,
  FLOW_FIRST_DAY,
  FLOW_GUARD_FIELD,
  FLOW_OUTPUTS_FIELD,
  FLOW_PICK_FIELD,
  FLOW_REF_FIELD,
  FLOW_SOURCES_FIELD,
  FLOW_TEAM_FIELD,
  FLOW_TEXT_FIELD,
  FLOW_TIME_FIELD,
  FLOW_VIEW_FIELD,
  SCHEDULE_MONTH_DAY_MAX,
  SCHEDULE_WEEKLY,
  WEEKDAY_LABELS,
} from '../../../../constants.js'
import ChipGroup from './ChipGroup/ChipGroup.jsx'
import OutputsInput from './OutputsInput/OutputsInput.jsx'
import PickedInput from './PickedInput/PickedInput.jsx'
import SourcesInput from './SourcesInput/SourcesInput.jsx'
import { useCheckedText } from '../hooks/useCheckedText/useCheckedText.js'
import { useReferenceInsert } from '../hooks/useReferenceInsert/useReferenceInsert.js'
import './BlockField.css'

const AREA_ROWS = 5

const WEEKDAY_OPTIONS = WEEKDAY_LABELS.map((name, index) => ({ value: index, name }))
const MONTH_DAY_OPTIONS = Array.from({ length: SCHEDULE_MONTH_DAY_MAX }, (_, index) => {
  return { value: index + FLOW_FIRST_DAY, name: String(index + FLOW_FIRST_DAY) }
})

const FIELD_INPUTS = {
  [FLOW_TEXT_FIELD]: TextInput,
  [FLOW_TIME_FIELD]: TimeInput,
  [FLOW_AREA_FIELD]: AreaInput,
  [FLOW_PICK_FIELD]: PickInput,
  [FLOW_REF_FIELD]: RefInput,
  [FLOW_DAY_FIELD]: DayInput,
  [FLOW_VIEW_FIELD]: PickedInput,
  [FLOW_BOT_FIELD]: PickedInput,
  [FLOW_TEAM_FIELD]: PickedInput,
  [FLOW_GUARD_FIELD]: PickedInput,
  [FLOW_SOURCES_FIELD]: SourcesInput,
  [FLOW_OUTPUTS_FIELD]: OutputsInput,
}

export default function BlockField({ field, values, data, about = {}, sources, picks, onChange }) {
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
        sources={sources}
        picks={picks}
        onChange={handleChange}
      />
      {field.help && <p className="block-field__help">{field.help}</p>}
    </div>
  )
}

function describeKept(invalidHelp, value) {
  return value ? `${invalidHelp} It keeps “${value}”.` : invalidHelp
}

function TextInput({ field, value, onChange }) {
  const { text, isInvalid, handleChange } = useCheckedText({ value, isValid: field.isValid, onChange })

  function handleTextChange(event) {
    handleChange(event.target.value)
  }

  return (
    <>
      <input
        className="input"
        aria-label={field.label}
        aria-invalid={isInvalid}
        value={text}
        onChange={handleTextChange}
      />
      {isInvalid && <p className="block-field__help">{describeKept(field.invalidHelp, value)}</p>}
    </>
  )
}

function TimeInput({ field, value, onChange }) {
  function handleTimeChange(event) {
    onChange(event.target.value)
  }

  return (
    <input type="time" className="input" aria-label={field.label} value={value ?? ''} onChange={handleTimeChange} />
  )
}

function AreaInput({ field, value, data, about, onChange }) {
  const { text, used, handleInsert } = useReferenceInsert({ value, about, onChange })

  function handleAreaChange(event) {
    onChange(event.target.value)
  }

  return (
    <>
      <textarea
        className="textarea"
        rows={AREA_ROWS}
        aria-label={field.label}
        value={text}
        onChange={handleAreaChange}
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

  function isPicked(option) {
    return option === picked
  }

  return <ChipGroup label={field.label} options={field.options} isOn={isPicked} onPick={onChange} />
}

function RefInput({ field, value, data, onChange }) {
  if (data.length === 0)
    return <p className="block-field__help">Join a block before this one to look at what it gives.</p>

  const options = data.map(reference => ({ value: reference, name: reference }))

  function isPicked(option) {
    return option === value
  }

  return <ChipGroup label={field.label} options={options} isOn={isPicked} onPick={onChange} />
}

function DayInput({ field, value, values, onChange }) {
  const options = values.repeats === SCHEDULE_WEEKLY ? WEEKDAY_OPTIONS : MONTH_DAY_OPTIONS

  function handleDayChange(event) {
    onChange(Number(event.target.value))
  }

  return (
    <select
      className="input input--select"
      aria-label={field.label}
      value={value ?? FLOW_FIRST_DAY}
      onChange={handleDayChange}
    >
      {options.map(option => (
        <option key={option.value} value={option.value}>
          {option.name}
        </option>
      ))}
    </select>
  )
}

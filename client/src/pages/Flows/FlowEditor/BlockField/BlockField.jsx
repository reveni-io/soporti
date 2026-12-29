import { useState } from 'react'
import { SCHEDULE_WEEKLY } from '../../../../constants.js'
import { useAuthedConfig } from '../../../../hooks/useAuthedConfig/useAuthedConfig.js'
import {
  getBots,
  getIntegrations,
  getShortcutTeams,
  getUsableGuards,
  getZendeskViews,
} from '../../../../services/services.js'
import { INTEGRATION_PREFIX } from '../../block-catalog.js'
import './BlockField.css'

const MAX_OUTPUTS = 3
const OUTPUT_NAME_RE = /[^a-z0-9_]/g
const VALID_OUTPUT_NAME_RE = /^[a-z][a-z0-9_]{0,29}$/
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

function ChipGroup({ label, options, isOn, onPick }) {
  return (
    <div className="block-field__row" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          className="chip chip--pill block-field__chip"
          aria-pressed={isOn(option.value)}
          onClick={() => onPick(option.value)}
        >
          {option.name}
        </button>
      ))}
    </div>
  )
}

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

const PICKS = {
  view: {
    load: getZendeskViews,
    noun: 'view',
    list: config => config.views.map(view => ({ id: String(view.id), title: view.title })),
  },
  bot: {
    load: getBots,
    noun: 'bot',
    list: config => config.bots.map(bot => ({ id: String(bot.id), title: bot.name })),
  },
  guard: {
    load: getUsableGuards,
    noun: 'guard',
    list: config => config.guards.map(guard => ({ id: guard.id, title: guard.name })),
  },
  team: {
    load: getShortcutTeams,
    noun: 'team',
    list: config => config.teams.map(team => ({ id: team.id, title: team.name })),
  },
}

function PickedInput({ field, value, token, onLogout, onChange }) {
  const pick = PICKS[field.kind]
  const { config, error } = useAuthedConfig(pick.load, token, onLogout)

  if (error) return <p className="alert alert--error">{error}</p>
  if (!config) return <p className="block-field__help">Loading your {pick.noun}s…</p>

  const options = pick.list(config)

  function handlePick(event) {
    onChange(options.find(option => option.id === event.target.value))
  }

  return (
    <select className="input" aria-label={field.label} value={value?.id ?? ''} onChange={handlePick}>
      <option value="" disabled>
        Pick a {pick.noun}
      </option>
      {options.map(option => (
        <option key={option.id} value={option.id}>
          {option.title}
        </option>
      ))}
    </select>
  )
}

function SourcesInput({ field, value, token, onLogout, onChange }) {
  const { config, error } = useAuthedConfig(getIntegrations, token, onLogout)
  const picked = value ?? []

  if (error) return <p className="alert alert--error">{error}</p>
  if (!config) return <p className="block-field__help">Loading your sources…</p>

  const options = config.integrations
    .filter(integration => integration.selectable)
    .map(integration => ({ value: `${INTEGRATION_PREFIX}${integration.id}`, name: integration.name }))
  const allSources = options.map(option => option.value)
  const on = picked.length > 0 ? picked : allSources

  function handleToggle(source) {
    const next = on.includes(source) ? on.filter(other => other !== source) : [...on, source]

    if (next.length === 0) return

    onChange(next.length === allSources.length ? [] : next)
  }

  return <ChipGroup label={field.label} options={options} isOn={source => on.includes(source)} onPick={handleToggle} />
}

function OutputName({ name, isTaken, onRename, onRemove }) {
  const [text, setText] = useState(name)
  const [saved, setSaved] = useState(name)

  if (name !== saved) {
    setSaved(name)
    setText(name)
  }

  function handleChange(event) {
    const next = event.target.value.toLowerCase().replace(OUTPUT_NAME_RE, '_')

    setText(next)
    if (!VALID_OUTPUT_NAME_RE.test(next) || isTaken(next)) return

    setSaved(next)
    onRename(next)
  }

  return (
    <div>
      <div className="block-field__output">
        <input
          className="input block-field__name"
          aria-label="Field name"
          aria-invalid={text !== name}
          value={text}
          onChange={handleChange}
        />
        <button type="button" className="btn btn--secondary btn--sm" aria-label={`Remove ${name}`} onClick={onRemove}>
          ×
        </button>
      </div>
      {text !== name && (
        <p className="block-field__help">Start with a letter and use a name no other field has. It keeps “{name}”.</p>
      )}
    </div>
  )
}

function OutputsInput({ value, onChange }) {
  const names = value ?? []

  function handleRename(index, name) {
    onChange(names.map((old, at) => (at === index ? name : old)))
  }

  function isTakenBy(index, candidate) {
    return names.some((other, at) => at !== index && other === candidate)
  }

  function handleRemove(index) {
    onChange(names.filter((_, at) => at !== index))
  }

  function handleAdd() {
    const free = Array.from({ length: MAX_OUTPUTS + 1 }, (_, at) => `field_${at + 1}`).find(
      name => !names.includes(name)
    )

    onChange([...names, free])
  }

  return (
    <div className="block-field__outputs">
      {names.map((name, index) => (
        <OutputName
          key={index}
          name={name}
          isTaken={candidate => isTakenBy(index, candidate)}
          onRename={next => handleRename(index, next)}
          onRemove={() => handleRemove(index)}
        />
      ))}
      <button
        type="button"
        className="chip chip--pill block-field__add"
        disabled={names.length >= MAX_OUTPUTS}
        onClick={handleAdd}
      >
        Add field
      </button>
    </div>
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

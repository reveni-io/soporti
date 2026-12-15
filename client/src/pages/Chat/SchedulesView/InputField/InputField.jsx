import {
  SCHEDULE_INPUT_ALL,
  SCHEDULE_INPUT_EACH,
  SCHEDULE_INPUT_GMAIL,
  SCHEDULE_INPUT_ZENDESK,
  ZENDESK_TICKET_STATUS_OPTIONS,
} from '../../../../constants.js'
import SegmentedControl from '../SegmentedControl/SegmentedControl.jsx'
import { INPUT_NONE, inputNouns, inputSourceOf, limitNote, switchInputSource } from '../schedule-input.js'
import ZendeskViewPicker from './ZendeskViewPicker/ZendeskViewPicker.jsx'
import './InputField.css'

const GMAIL_QUERY_MAX_LENGTH = 500
const SOURCE_OPTIONS = [
  { value: INPUT_NONE, label: 'None' },
  { value: SCHEDULE_INPUT_ZENDESK, label: 'Zendesk tickets' },
  { value: SCHEDULE_INPUT_GMAIL, label: 'Gmail threads' },
]
const STATUS_ORDER = ZENDESK_TICKET_STATUS_OPTIONS.map(option => option.value)

export default function InputField({ token, onLogout, input, frequency, sourcesNote, onChange }) {
  function handleSourceChange(source) {
    onChange(switchInputSource(input, source))
  }

  function handlePatch(patch) {
    onChange({ ...input, ...patch })
  }

  return (
    <div className="input-field">
      <p className="input-field__lead">
        Optional. Before each run Soporti fetches these items itself, so the agent never has to search for them or page
        through them.
      </p>
      <SegmentedControl
        label="Input"
        options={SOURCE_OPTIONS}
        value={inputSourceOf(input)}
        onChange={handleSourceChange}
      />
      {!input && (
        <p className="input-field__hint">
          Without input a run works as today: Soporti answers the prompt on its own and finds whatever it needs.
        </p>
      )}
      {input?.source === SCHEDULE_INPUT_ZENDESK && (
        <ZendeskSettings token={token} onLogout={onLogout} input={input} onPatch={handlePatch} />
      )}
      {input?.source === SCHEDULE_INPUT_GMAIL && <GmailSettings input={input} onPatch={handlePatch} />}
      {input && <ModeSettings input={input} frequency={frequency} onPatch={handlePatch} />}
      {sourcesNote && <p className="note">{sourcesNote}</p>}
    </div>
  )
}

function ZendeskSettings({ token, onLogout, input, onPatch }) {
  function handleStatusToggle(status) {
    const isOn = input.statuses.includes(status)
    const statuses = isOn ? input.statuses.filter(entry => entry !== status) : [...input.statuses, status]

    onPatch({ statuses: STATUS_ORDER.filter(entry => statuses.includes(entry)) })
  }

  return (
    <>
      <div className="input-field__group">
        <span className="input-field__label">Views</span>
        <ZendeskViewPicker
          token={token}
          onLogout={onLogout}
          selected={input.views}
          onChange={views => onPatch({ views })}
        />
      </div>
      <div className="input-field__group" role="group" aria-label="Status">
        <span className="input-field__label">Status</span>
        <div className="input-field__toggles">
          {ZENDESK_TICKET_STATUS_OPTIONS.map(option => (
            <button
              key={option.value}
              type="button"
              className="input-field__toggle"
              aria-pressed={input.statuses.includes(option.value)}
              onClick={() => handleStatusToggle(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <label className="input-field__check">
        <input
          type="checkbox"
          checked={input.includeOtherTickets}
          onChange={event => onPatch({ includeOtherTickets: event.target.checked })}
        />
        <span>
          Also attach the customer’s other tickets{' '}
          <span className="input-field__muted">the 5 most recent, only what was sent to the customer</span>
        </span>
      </label>
      <p className="input-field__hint">
        A ticket comes in when its latest public message is from the customer, arrived since the previous run, and has
        no internal note after it. Each customer message comes in once, never twice.
      </p>
    </>
  )
}

function GmailSettings({ input, onPatch }) {
  return (
    <>
      <label className="input-field__group">
        <span className="input-field__label">Gmail search</span>
        <input
          type="text"
          className="input"
          placeholder="e.g. label:legal-disputas"
          maxLength={GMAIL_QUERY_MAX_LENGTH}
          value={input.query}
          onChange={event => onPatch({ query: event.target.value })}
        />
      </label>
      <p className="input-field__hint">
        Each run gets the threads with a new message since the previous run that you did not send yourself and nobody
        answered after it.
      </p>
    </>
  )
}

function ModeSettings({ input, frequency, onPatch }) {
  const { one } = inputNouns(input)

  return (
    <div className="input-field__group" role="group" aria-label="Run the agent">
      <span className="input-field__label">Run the agent</span>
      <div className="input-field__modes">
        <ModeCard
          label={`Once per ${one}`}
          description={`Each ${one} gets its own run with your prompt.`}
          isSelected={input.mode === SCHEDULE_INPUT_EACH}
          onSelect={() => onPatch({ mode: SCHEDULE_INPUT_EACH })}
        />
        <ModeCard
          label="Once with all of them"
          description={`One run with every ${one} attached. For digests and summaries.`}
          isSelected={input.mode === SCHEDULE_INPUT_ALL}
          onSelect={() => onPatch({ mode: SCHEDULE_INPUT_ALL })}
        />
      </div>
      <p className="input-field__hint">{limitNote(input, frequency)}</p>
    </div>
  )
}

function ModeCard({ label, description, isSelected, onSelect }) {
  return (
    <button type="button" className="input-field__mode" aria-pressed={isSelected} onClick={onSelect}>
      <span className="input-field__mode-label">{label}</span>
      <span className="input-field__mode-description">{description}</span>
    </button>
  )
}

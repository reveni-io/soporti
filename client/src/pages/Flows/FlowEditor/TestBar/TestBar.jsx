import { useState } from 'react'
import { FLOW_CUSTOMER_FIELD, FLOW_GMAIL_EMAILS_BLOCK, FLOW_ZENDESK_TICKETS_BLOCK } from '../../../../constants.js'
import { describeTest, isTestLive } from '../flow-test.js'
import './TestBar.css'

const SAMPLE_TICKET = {
  subject: 'My order arrived damaged',
  [FLOW_CUSTOMER_FIELD]: 'Alex Kim',
  body: 'The box was crushed and the mug inside is broken. Can you send me a new one?',
}

const SAMPLES = {
  [FLOW_ZENDESK_TICKETS_BLOCK]: { legend: 'Sample ticket', person: 'Customer' },
  [FLOW_GMAIL_EMAILS_BLOCK]: { legend: 'Sample email', person: 'From' },
}

export default function TestBar({ startType, test, isBusy, error, onStart, onStop }) {
  const [sample, setSample] = useState(SAMPLE_TICKET)
  const kind = SAMPLES[startType]
  const fields = [
    { name: 'subject', label: 'Subject' },
    { name: FLOW_CUSTOMER_FIELD, label: kind?.person },
    { name: 'body', label: 'Message' },
  ]

  function handleFieldChange(event) {
    const { name, value } = event.target

    setSample(current => ({ ...current, [name]: value }))
  }

  function handleSubmit(event) {
    event.preventDefault()
    onStart(kind ? sample : {})
  }

  return (
    <form className="card card--floating test-bar" aria-label="Test the flow" onSubmit={handleSubmit}>
      {kind && (
        <fieldset className="test-bar__sample">
          <legend className="test-bar__legend">{kind.legend}</legend>
          {fields.map(field => (
            <input
              key={field.name}
              name={field.name}
              className="input test-bar__input"
              aria-label={field.label}
              placeholder={field.label}
              value={sample[field.name]}
              onChange={handleFieldChange}
            />
          ))}
        </fieldset>
      )}
      <div className="test-bar__row">
        {isTestLive(test) ? (
          <button type="button" className="btn btn--secondary btn--sm" disabled={isBusy} onClick={() => onStop()}>
            Stop the test
          </button>
        ) : (
          <button type="submit" className="btn btn--primary btn--sm" disabled={isBusy}>
            Test flow
          </button>
        )}
        <p className="test-bar__status" aria-live="polite">
          {describeTest(test)}
        </p>
      </div>
      {error && <p className="alert alert--error">{error}</p>}
    </form>
  )
}

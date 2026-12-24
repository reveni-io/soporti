import { useState } from 'react'
import { describeTest } from '../flow-test.js'
import { isTestLive } from '../hooks/useFlowTest/useFlowTest.js'
import './TestBar.css'

const SAMPLE_TICKET = {
  subject: 'My order arrived damaged',
  customer: 'Alex Kim',
  body: 'The box was crushed and the mug inside is broken. Can you send me a new one?',
}
const SAMPLES = {
  zendesk_tickets: { legend: 'Sample ticket', person: 'Customer' },
  gmail_emails: { legend: 'Sample email', person: 'From' },
}

function buttonLabel(test) {
  if (!isTestLive(test)) return 'Test flow'

  return test.ask ? 'Waiting for you' : 'Testing…'
}

export default function TestBar({ startType, test, isBusy, error, onStart }) {
  const [sample, setSample] = useState(SAMPLE_TICKET)
  const kind = SAMPLES[startType]
  const fields = [
    { name: 'subject', label: 'Subject' },
    { name: 'customer', label: kind?.person },
    { name: 'body', label: 'Message' },
  ]

  function handleField(name, value) {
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
              className="input test-bar__input"
              aria-label={field.label}
              placeholder={field.label}
              value={sample[field.name]}
              onChange={event => handleField(field.name, event.target.value)}
            />
          ))}
        </fieldset>
      )}
      <div className="test-bar__row">
        <button type="submit" className="btn btn--primary btn--sm" disabled={isBusy || isTestLive(test)}>
          {buttonLabel(test)}
        </button>
        <p className="test-bar__status" aria-live="polite">
          {describeTest(test)}
        </p>
      </div>
      {error && <p className="alert alert--error">{error}</p>}
    </form>
  )
}

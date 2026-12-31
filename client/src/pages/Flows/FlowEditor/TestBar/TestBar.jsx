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
const TEST_LABEL = 'Test flow'
const WAITING_LABEL = 'Waiting for you'
const TESTING_LABEL = 'Testing…'

function buttonLabel(test) {
  if (!isTestLive(test)) return TEST_LABEL

  return test.ask ? WAITING_LABEL : TESTING_LABEL
}

export default function TestBar({ startType, test, isBusy, error, onStart }) {
  const [sample, setSample] = useState(SAMPLE_TICKET)
  const kind = SAMPLES[startType]
  const fields = [
    { name: 'subject', label: 'Subject' },
    { name: FLOW_CUSTOMER_FIELD, label: kind?.person },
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

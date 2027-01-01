import { describeTest, isTestLive } from '../flow-test.js'
import { useTestSample } from '../hooks/useTestSample/useTestSample.js'
import './TestBar.css'

export default function TestBar({ startType, test, isBusy, error, onStart, onStop }) {
  const { kind, fields, sample, updateField, trigger } = useTestSample(startType)

  function handleFieldChange(event) {
    updateField(event.target.name, event.target.value)
  }

  function handleSubmit(event) {
    event.preventDefault()
    onStart(trigger)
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

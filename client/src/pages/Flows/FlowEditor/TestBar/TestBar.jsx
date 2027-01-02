import { describeTest, isTestLive } from '../flow-test.js'
import { useTestSample } from '../hooks/useTestSample/useTestSample.js'
import './TestBar.css'

const STOP_LABEL = 'Stop the test'
const TEST_LABEL = 'Test flow'
const STOP_TYPE = 'button'
const TEST_TYPE = 'submit'
const STOP_CLASS_NAME = 'btn btn--secondary btn--sm'
const TEST_CLASS_NAME = 'btn btn--primary btn--sm'

export default function TestBar({ startType, test, isBusy, error, onStart, onStop }) {
  const { kind, fields, sample, handleSampleChange, trigger } = useTestSample(startType)

  function handleFieldChange(event) {
    handleSampleChange(event.target.name, event.target.value)
  }

  function handleSubmit(event) {
    event.preventDefault()
    onStart(trigger)
  }

  const isLive = isTestLive(test)
  const status = describeTest(test)
  const buttonType = isLive ? STOP_TYPE : TEST_TYPE
  const buttonClassName = isLive ? STOP_CLASS_NAME : TEST_CLASS_NAME
  const buttonLabel = isLive ? STOP_LABEL : TEST_LABEL

  function handleButtonClick() {
    if (isLive) onStop()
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
        <button type={buttonType} className={buttonClassName} disabled={isBusy} onClick={handleButtonClick}>
          {buttonLabel}
        </button>
        <p className="test-bar__status" aria-live="polite">
          {status}
        </p>
      </div>
      {error && <p className="alert alert--error">{error}</p>}
    </form>
  )
}

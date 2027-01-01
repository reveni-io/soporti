import Icon from '../../../../../../common/Icon/Icon.jsx'
import { useOutputName } from '../../../hooks/useOutputName/useOutputName.js'
import './OutputName.css'

const REMOVE_ICON_SIZE = 14

export default function OutputName({ name, isTaken, onRename, onRemove }) {
  const { text, isInvalid, handleChange } = useOutputName({ name, isTaken, onRename })

  function handleNameChange(event) {
    handleChange(event.target.value)
  }

  return (
    <div>
      <div className="output-name">
        <input
          className="input output-name__input"
          aria-label="Field name"
          aria-invalid={isInvalid}
          value={text}
          onChange={handleNameChange}
        />
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          aria-label={`Remove ${name}`}
          onClick={() => onRemove()}
        >
          <Icon name="close" size={REMOVE_ICON_SIZE} />
        </button>
      </div>
      {isInvalid && (
        <p className="output-name__help">Start with a letter and use a name no other field has. It keeps “{name}”.</p>
      )}
    </div>
  )
}

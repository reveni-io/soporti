import { nextOutputName } from '../../block-fields.js'
import { useOutputName } from '../../hooks/useOutputName/useOutputName.js'
import './OutputsInput.css'

export default function OutputsInput({ value, onChange }) {
  const names = value ?? []
  const nextName = nextOutputName(names)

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
    onChange([...names, nextName])
  }

  return (
    <div className="outputs-input">
      {names.map((name, index) => (
        <OutputName
          key={index}
          name={name}
          isTaken={candidate => isTakenBy(index, candidate)}
          onRename={next => handleRename(index, next)}
          onRemove={() => handleRemove(index)}
        />
      ))}
      <button type="button" className="chip chip--pill outputs-input__add" disabled={!nextName} onClick={handleAdd}>
        Add field
      </button>
    </div>
  )
}

function OutputName({ name, isTaken, onRename, onRemove }) {
  const { text, isInvalid, change } = useOutputName({ name, isTaken, onRename })

  return (
    <div>
      <div className="outputs-input__field">
        <input
          className="input outputs-input__name"
          aria-label="Field name"
          aria-invalid={isInvalid}
          value={text}
          onChange={event => change(event.target.value)}
        />
        <button type="button" className="btn btn--secondary btn--sm" aria-label={`Remove ${name}`} onClick={onRemove}>
          ×
        </button>
      </div>
      {isInvalid && (
        <p className="block-field__help">Start with a letter and use a name no other field has. It keeps “{name}”.</p>
      )}
    </div>
  )
}

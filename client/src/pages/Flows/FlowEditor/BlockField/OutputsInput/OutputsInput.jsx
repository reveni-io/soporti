import { nextOutputName } from '../../../block-fields.js'
import OutputName from './OutputName/OutputName.jsx'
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

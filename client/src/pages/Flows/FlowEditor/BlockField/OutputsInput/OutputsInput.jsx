import { useOutputList } from '../../hooks/useOutputList/useOutputList.js'
import OutputName from './OutputName/OutputName.jsx'
import './OutputsInput.css'

export default function OutputsInput({ value, onChange }) {
  const { names, nextName, handleRename, isTakenBy, handleRemove, handleAdd } = useOutputList({ value, onChange })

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

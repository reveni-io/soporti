import { useOutputList } from '../../hooks/useOutputList/useOutputList.js'
import OutputName from './OutputName/OutputName.jsx'
import './OutputsInput.css'

export default function OutputsInput({ value, onChange }) {
  const { rows, nextName, handleRename, isTakenBy, handleRemove, handleAdd } = useOutputList({ value, onChange })

  return (
    <div className="outputs-input">
      {rows.map((row, index) => (
        <OutputName
          key={row.id}
          name={row.name}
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

import { useOutputList } from '../../hooks/useOutputList/useOutputList.js'
import OutputName from './OutputName/OutputName.jsx'
import './OutputsInput.css'

export default function OutputsInput({ value, onChange }) {
  const { names, nextName, rename, isTakenBy, remove, add } = useOutputList({ value, onChange })

  return (
    <div className="outputs-input">
      {names.map((name, index) => (
        <OutputName
          key={index}
          name={name}
          isTaken={candidate => isTakenBy(index, candidate)}
          onRename={next => rename(index, next)}
          onRemove={() => remove(index)}
        />
      ))}
      <button type="button" className="chip chip--pill outputs-input__add" disabled={!nextName} onClick={add}>
        Add field
      </button>
    </div>
  )
}

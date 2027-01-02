import { usePickedChoices } from '../../hooks/usePickedChoices/usePickedChoices.js'
import './PickedInput.css'

export default function PickedInput({ field, value, picks, onChange }) {
  const { noun, error, isLoading, options, isGone } = usePickedChoices({ kind: field.kind, picks, value })

  if (error) return <p className="alert alert--error">{error}</p>
  if (isLoading) return <p className="picked-input__loading">Loading your {noun}s…</p>

  function handlePick(event) {
    onChange(options.find(option => option.id === event.target.value))
  }

  return (
    <select className="input input--select" aria-label={field.label} value={value?.id ?? ''} onChange={handlePick}>
      <option value="" disabled>
        Pick a {noun}
      </option>
      {isGone && <option value={value.id}>{value.title || value.id} (no longer available)</option>}
      {options.map(option => (
        <option key={option.id} value={option.id}>
          {option.title}
        </option>
      ))}
    </select>
  )
}

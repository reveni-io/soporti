import './ChipGroup.css'

export default function ChipGroup({ label, options, isOn, onPick }) {
  return (
    <div className="chip-group" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          className="chip chip--pill chip-group__chip"
          aria-pressed={isOn(option.value)}
          onClick={() => onPick(option.value)}
        >
          {option.name}
        </button>
      ))}
    </div>
  )
}

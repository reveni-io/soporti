export default function ChipGroup({ label, options, isOn, onPick }) {
  return (
    <div className="block-field__row" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          className="chip chip--pill block-field__chip"
          aria-pressed={isOn(option.value)}
          onClick={() => onPick(option.value)}
        >
          {option.name}
        </button>
      ))}
    </div>
  )
}

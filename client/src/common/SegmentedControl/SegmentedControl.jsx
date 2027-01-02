import Icon from '../Icon/Icon.jsx'
import './SegmentedControl.css'

const OPTION_ICON_SIZE = 14

export default function SegmentedControl({ label, options, value, onChange }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          className="segmented__option"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.icon && <Icon name={option.icon} size={OPTION_ICON_SIZE} />}
          {option.label}
          {option.count !== undefined && (
            <>
              {' '}
              <span className={option.isAlert ? 'segmented__count segmented__count--alert' : 'segmented__count'}>
                {option.count}
              </span>
            </>
          )}
        </button>
      ))}
    </div>
  )
}

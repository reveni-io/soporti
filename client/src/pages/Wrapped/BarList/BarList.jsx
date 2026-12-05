import RollingNumber from '../RollingNumber/RollingNumber.jsx'
import './BarList.css'

export default function BarList({ items, label, startStep = 0, isMono = false }) {
  const max = Math.max(...items.map(item => item.value))

  return (
    <ul className={isMono ? 'bar-list bar-list--mono' : 'bar-list'} aria-label={label}>
      {items.map((item, index) => (
        <BarRow key={item.label} item={item} share={item.value / max} step={startStep + index} />
      ))}
    </ul>
  )
}

function BarRow({ item, share, step }) {
  return (
    <li className="bar-list__item wrapped-rise" style={{ '--wrapped-step': step }}>
      <span className="bar-list__name">{item.label}</span>
      <span className="bar-list__value">
        <RollingNumber value={item.value} step={step} />
      </span>
      <span className="bar-list__track">
        <span className="bar-list__fill wrapped-grow-x" style={{ '--wrapped-step': step, '--bar-share': share }} />
      </span>
    </li>
  )
}

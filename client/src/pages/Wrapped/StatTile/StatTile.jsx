import './StatTile.css'

export default function StatTile({ value, caption, step = 0 }) {
  return (
    <div className="stat-tile wrapped-pop" style={{ '--wrapped-step': step }}>
      <span className="stat-tile__value">{value}</span>
      <span className="stat-tile__caption">{caption}</span>
    </div>
  )
}

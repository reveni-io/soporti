import './Snowfall.css'

export default function Snowfall({ draftLength = 0 }) {
  return (
    <span className="snowfall" aria-hidden="true">
      <span className="snowfall__sky">
        <span className="snowfall__landscape" />
        <span className="snowfall__flakes" />
        <span className="snowfall__veil" style={{ '--draft-width': `${draftLength}ch` }} />
      </span>
    </span>
  )
}

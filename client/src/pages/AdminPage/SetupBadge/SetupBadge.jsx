import './SetupBadge.css'

export default function SetupBadge({ configured }) {
  if (configured) {
    return (
      <span className="badge badge--success setup-badge">
        <span className="setup-badge__dot setup-badge__dot--on" aria-hidden="true" />
        Configured
      </span>
    )
  }

  return (
    <span className="badge setup-badge">
      <span className="setup-badge__dot" aria-hidden="true" />
      Not configured
    </span>
  )
}

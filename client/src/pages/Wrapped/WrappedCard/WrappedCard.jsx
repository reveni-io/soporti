import './WrappedCard.css'

export default function WrappedCard({ tone, label, className = '', decor = null, children }) {
  return (
    <section className={`wrapped-card wrapped-card--${tone} ${className}`} aria-label={label}>
      {decor && (
        <div className="wrapped-card__decor" aria-hidden="true">
          {decor}
        </div>
      )}
      <div className="wrapped-card__body">
        <p className="wrapped-card__label wrapped-rise">{label}</p>
        {children}
      </div>
    </section>
  )
}

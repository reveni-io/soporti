import WaitingAsk from './WaitingAsk/WaitingAsk.jsx'
import './WaitingAsks.css'

export default function WaitingAsks({ asks, error, token, onLogout }) {
  if (asks.length === 0 && error) return <p className="alert alert--error">{error}</p>
  if (asks.length === 0) return null

  return (
    <section className="waiting-asks" aria-label="Waiting for you">
      <h2 className="waiting-asks__title">Waiting for you</h2>
      {error && <p className="waiting-asks__error">{error}</p>}
      <ul className="waiting-asks__list">
        {asks.map(ask => (
          <WaitingAsk key={ask.id} ask={ask} token={token} onLogout={onLogout} />
        ))}
      </ul>
    </section>
  )
}

import WaitingAsk from './WaitingAsk/WaitingAsk.jsx'
import { FLOW_WAITING_FOR_YOU } from '../../../../constants.js'
import './WaitingAsks.css'

export default function WaitingAsks({ asks, error, token, onLogout, onStale }) {
  if (asks.length === 0 && error) return <p className="alert alert--error">{error}</p>
  if (asks.length === 0) return null

  return (
    <section className="waiting-asks" aria-label={FLOW_WAITING_FOR_YOU}>
      <h2 className="waiting-asks__title">{FLOW_WAITING_FOR_YOU}</h2>
      {error && <p className="waiting-asks__error">{error}</p>}
      <ul className="waiting-asks__list">
        {asks.map(ask => (
          <WaitingAsk key={ask.id} ask={ask} token={token} onLogout={onLogout} onStale={onStale} />
        ))}
      </ul>
    </section>
  )
}

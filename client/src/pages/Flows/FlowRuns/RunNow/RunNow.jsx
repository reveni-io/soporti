import { useState } from 'react'
import { isUnauthorized, runFlow } from '../../../../services/services.js'
import { startsFromTicket } from '../../block-catalog.js'
import './RunNow.css'

const TICKET_MAX_LENGTH = 200

export default function RunNow({ flow, token, onLogout, onStarted }) {
  const [ticket, setTicket] = useState('')
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState(null)
  const needsTicket = startsFromTicket(flow.graph)

  async function handleSubmit(event) {
    event.preventDefault()
    setIsStarting(true)

    try {
      const { run } = await runFlow(token, flow.id, ticket.trim())

      setError(null)
      setTicket('')
      onStarted(run)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setError(err.message)
    } finally {
      setIsStarting(false)
    }
  }

  return (
    <form className="run-now" onSubmit={handleSubmit}>
      {needsTicket && (
        <input
          className="input run-now__ticket"
          aria-label="Zendesk ticket"
          placeholder="Ticket number or link"
          maxLength={TICKET_MAX_LENGTH}
          value={ticket}
          onChange={event => setTicket(event.target.value)}
        />
      )}
      <button
        type="submit"
        className="btn btn--primary btn--sm"
        disabled={isStarting || (needsTicket && !ticket.trim())}
      >
        {isStarting ? 'Starting…' : 'Run now'}
      </button>
      {error && <p className="alert alert--error run-now__error">{error}</p>}
    </form>
  )
}

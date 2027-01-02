import { useRunNow } from '../hooks/useRunNow/useRunNow.js'
import { FLOW_TICKET_MAX_LENGTH } from '../../../../constants.js'
import './RunNow.css'

const STARTING_LABEL = 'Starting…'
const RUN_NOW_LABEL = 'Run now'

export default function RunNow({ flow, token, onLogout, onStarted }) {
  const { needsTicket, ticket, setTicket, isStarting, canStart, error, handleStart } = useRunNow({
    flow,
    token,
    onLogout,
    onStarted,
  })

  function handleSubmit(event) {
    event.preventDefault()
    handleStart()
  }

  function handleTicketChange(event) {
    setTicket(event.target.value)
  }

  const label = isStarting ? STARTING_LABEL : RUN_NOW_LABEL

  return (
    <form className="run-now" onSubmit={handleSubmit}>
      {needsTicket && (
        <input
          className="input run-now__ticket"
          aria-label="Zendesk ticket"
          placeholder="Ticket number or link"
          maxLength={FLOW_TICKET_MAX_LENGTH}
          value={ticket}
          onChange={handleTicketChange}
        />
      )}
      <button type="submit" className="btn btn--primary btn--sm" disabled={!canStart}>
        {label}
      </button>
      {error && <p className="alert alert--error run-now__error">{error}</p>}
    </form>
  )
}

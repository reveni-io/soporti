import { useState } from 'react'
import { isUnauthorized, runFlow } from '../../../../../services/services.js'
import { startsFromTicket } from '../../../block-catalog.js'

export function useRunNow({ flow, token, onLogout, onStarted }) {
  const [ticket, setTicket] = useState('')
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState(null)
  const needsTicket = startsFromTicket(flow.graph)

  async function start() {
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

  return {
    needsTicket,
    ticket,
    setTicket,
    isStarting,
    canStart: !isStarting && (!needsTicket || ticket.trim() !== ''),
    error,
    start,
  }
}

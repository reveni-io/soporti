import { useState } from 'react'
import { isUnauthorized, runFlow } from '../../../../../services/services.js'
import { startsFromTicket } from '../../../block-catalog.js'

export function useRunNow({ flow, token, onLogout, onStarted }) {
  const [ticket, setTicket] = useState('')
  const [isStarting, setIsStarting] = useState(false)
  const [error, setError] = useState(null)
  const needsTicket = startsFromTicket(flow.graph)

  async function handleStart() {
    setIsStarting(true)
    setError(null)

    try {
      const { run } = await runFlow(token, flow.id, ticket.trim())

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
    handleStart,
  }
}

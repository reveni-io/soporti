import { useState } from 'react'
import { answerFlowAsk, isConflict, isUnauthorized } from '../../../../services/services.js'

export function useAnswerAsk({ token, onLogout, onAnswered, onStale }) {
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState(null)

  async function answer(askId, reply) {
    setIsSending(true)
    setError(null)

    try {
      const { ask } = await answerFlowAsk(token, askId, reply)

      onAnswered(ask)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }

      setError(err.message)

      if (isConflict(err)) onStale?.()
    } finally {
      setIsSending(false)
    }
  }

  return { answer, isSending, error }
}

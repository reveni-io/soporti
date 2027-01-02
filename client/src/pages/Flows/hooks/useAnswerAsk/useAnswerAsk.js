import { useState } from 'react'
import { answerFlowAsk, isUnauthorized } from '../../../../services/services.js'

export function useAnswerAsk({ token, onLogout, onAnswered }) {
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
    } finally {
      setIsSending(false)
    }
  }

  return { answer, isSending, error }
}

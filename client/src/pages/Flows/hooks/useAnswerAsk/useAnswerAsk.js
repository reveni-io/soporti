import { useState } from 'react'
import { answerFlowAsk, isUnauthorized } from '../../../../services/services.js'

export function useAnswerAsk({ token, onLogout, onAnswered }) {
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState(null)

  async function answer(askId, body) {
    setIsSending(true)

    try {
      const { ask } = await answerFlowAsk(token, askId, body)

      onAnswered(ask)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setError(err.message)
      setIsSending(false)
    }
  }

  return { answer, isSending, error }
}

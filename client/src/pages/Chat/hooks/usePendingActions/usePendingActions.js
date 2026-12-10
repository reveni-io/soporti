import { useState } from 'react'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'

export function usePendingActions({ onLogout, onChanged }) {
  const action = useSaveField(onLogout)
  const [pending, setPending] = useState(null)

  async function perform(name, request, { reload = true } = {}) {
    setPending(name)
    const isDone = await action.save(request)
    if (isDone && reload) await onChanged()
    setPending(null)
    return isDone
  }

  return { pending, error: action.error, clearError: action.clearError, perform }
}

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createFlow, isUnauthorized } from '../../../../../services/services.js'
import { flowPath } from '../../../block-catalog.js'

export function useFlowCreate({ token, onLogout }) {
  const [error, setError] = useState(null)
  const [isTemplateError, setIsTemplateError] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const navigate = useNavigate()

  async function handleCreate(draft, { isTemplate = false } = {}) {
    setIsCreating(true)
    setError(null)
    setIsTemplateError(isTemplate)

    try {
      const { flow } = await createFlow(token, draft)

      navigate(flowPath(flow.id))
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }

      setError(err.message)
    } finally {
      setIsCreating(false)
    }
  }

  return { error, isTemplateError, isCreating, handleCreate }
}

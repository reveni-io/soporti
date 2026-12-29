import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ROUTES } from '../../../../../router/constants.js'
import { deleteFlow, isUnauthorized, setFlowEnabled } from '../../../../../services/services.js'

export function useFlowActions({ flow, token, onLogout }) {
  const [enabled, setEnabled] = useState(flow.enabled)
  const [notice, setNotice] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const navigate = useNavigate()

  async function tryAction(action) {
    try {
      await action()
      setNotice(null)
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setNotice(err.message)
    }
  }

  function toggle(flush) {
    return tryAction(async () => {
      await flush()
      const { flow: saved } = await setFlowEnabled(token, flow.id, !enabled)

      setEnabled(saved.enabled)
    })
  }

  async function remove() {
    setIsDeleting(true)
    await tryAction(async () => {
      await deleteFlow(token, flow.id)
      navigate(ROUTES.FLOWS)
    })
    setIsDeleting(false)
  }

  return { enabled, setEnabled, notice, isDeleting, toggle, remove }
}

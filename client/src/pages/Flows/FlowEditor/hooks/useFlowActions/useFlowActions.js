import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ROUTES } from '../../../../../router/constants.js'
import { deleteFlow, isUnauthorized, setFlowEnabled } from '../../../../../services/services.js'

const TURNED_OFF_NOTICE = 'The flow is off: this change left it incomplete. Turn it on again to see what is missing.'

export function useFlowActions({ flow, token, onLogout }) {
  const [isEnabled, setIsEnabled] = useState(flow.enabled)
  const [notice, setNotice] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isToggling, setIsToggling] = useState(false)
  const isMountedRef = useRef(true)
  const navigate = useNavigate()

  useEffect(() => {
    isMountedRef.current = true

    return () => {
      isMountedRef.current = false
    }
  }, [])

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

  async function handleToggle(flush) {
    setIsToggling(true)
    await tryAction(async () => {
      await flush()
      const { flow: saved } = await setFlowEnabled(token, flow.id, !isEnabled)

      setIsEnabled(saved.enabled)
    })
    setIsToggling(false)
  }

  function handleSaved(saved, { isTurnedOff }) {
    if (isTurnedOff) setNotice(TURNED_OFF_NOTICE)

    setIsEnabled(saved.enabled)
  }

  async function handleRemove() {
    setIsDeleting(true)
    await tryAction(async () => {
      await deleteFlow(token, flow.id)
      if (!isMountedRef.current) return

      navigate(ROUTES.FLOWS)
    })
    setIsDeleting(false)
  }

  return { isEnabled, notice, isDeleting, isToggling, handleToggle, handleRemove, handleSaved }
}

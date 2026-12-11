import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../../hooks/useAuth/useAuth.js'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { impersonateUser } from '../../../../services/services.js'
import { ROUTES } from '../../../../router/constants.js'

export function useImpersonation(token, onLogout) {
  const { startImpersonation } = useAuth()
  const navigate = useNavigate()
  const [candidate, setCandidate] = useState(null)
  const { saving: isStarting, error, save, clearError } = useSaveField(onLogout)

  function choose(user) {
    clearError()
    setCandidate(user)
  }

  function cancel() {
    clearError()
    setCandidate(null)
  }

  async function confirm() {
    await save(async () => {
      startImpersonation(await impersonateUser(token, candidate.id))
      navigate(ROUTES.CHAT)
    })
  }

  return { candidate, isStarting, error, choose, cancel, confirm }
}

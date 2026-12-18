import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth/useAuth.js'
import AuthGate from '../../common/AuthGate/AuthGate.jsx'
import { ROUTES } from '../../router/constants.js'

export default function LoginPage() {
  const { isAuthenticated } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (isAuthenticated) {
      navigate(ROUTES.CHAT, { replace: true })
    }
  }, [isAuthenticated, navigate])

  return <AuthGate />
}

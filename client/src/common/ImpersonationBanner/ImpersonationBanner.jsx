import { useNavigate } from 'react-router-dom'
import Icon from '../Icon/Icon.jsx'
import { useAuth } from '../../hooks/useAuth/useAuth.js'
import { ROUTES } from '../../router/constants.js'
import './ImpersonationBanner.css'

export default function ImpersonationBanner() {
  const { impersonator, user, stopImpersonation } = useAuth()
  const navigate = useNavigate()

  function handleExit() {
    stopImpersonation()
    navigate(ROUTES.ADMIN_USERS)
  }

  if (!impersonator) return null

  return (
    <div className="impersonation-banner" role="status">
      <Icon name="users" size={14} className="impersonation-banner__icon" />
      <p className="impersonation-banner__text">
        Viewing as <strong>{user?.name || user?.email}</strong>
      </p>
      <button type="button" className="btn btn--secondary btn--sm" onClick={handleExit}>
        Exit
      </button>
    </div>
  )
}

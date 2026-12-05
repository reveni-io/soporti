import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth/useAuth.js'
import { useWrapped } from './hooks/useWrapped/useWrapped.js'
import WrappedPlayer from './WrappedPlayer/WrappedPlayer.jsx'
import { ROUTES } from '../../router/constants.js'
import './Wrapped.css'

export default function Wrapped() {
  const { token, logout } = useAuth()
  const { wrapped, loading, error } = useWrapped(token, logout)

  if (error) {
    return (
      <div className="wrapped-page">
        <p className="alert alert--error">{error}</p>
        <Link className="btn btn--secondary" to={ROUTES.CHAT}>
          Back to chat
        </Link>
      </div>
    )
  }

  if (loading || !wrapped) {
    return (
      <div className="wrapped-page">
        <p className="wrapped-page__status">Loading your Wrapped…</p>
      </div>
    )
  }

  return <WrappedPlayer wrapped={wrapped} />
}

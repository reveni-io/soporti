import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth/useAuth.js'
import { useVideos } from '../../hooks/useVideos/useVideos.js'
import { ROUTES } from '../../router/constants.js'
import Icon from '../../common/Icon/Icon.jsx'
import VideoGrid from './VideoGrid/VideoGrid.jsx'
import NewVideoModal from './NewVideoModal/NewVideoModal.jsx'
import './Videos.css'

const BACK_ICON_SIZE = 20

export default function Videos() {
  const { token, logout } = useAuth()
  const navigate = useNavigate()
  const { videos, loading, error } = useVideos(token, logout)
  const [isCreating, setIsCreating] = useState(false)
  const [query, setQuery] = useState('')

  function handleCreated(video) {
    navigate(ROUTES.VIDEO.replace(':id', video.id))
  }

  return (
    <div className="videos">
      <header className="videos__header">
        <Link className="videos__back page-back" to={ROUTES.CHAT} aria-label="Back to chat">
          <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
          <span className="page-back__label">&larr; Chat</span>
        </Link>
        <h1 className="videos__title">Videos</h1>
        <input
          className="input videos__search"
          type="search"
          aria-label="Search videos"
          placeholder="Search by title or repo"
          value={query}
          onChange={event => setQuery(event.target.value)}
        />
        <button type="button" className="btn btn--primary" onClick={() => setIsCreating(true)}>
          New video
        </button>
      </header>

      <main className="videos__body">
        <VideoGrid videos={videos} query={query} loading={loading} error={error} token={token} onLogout={logout} />
      </main>

      {isCreating && (
        <NewVideoModal token={token} onLogout={logout} onClose={() => setIsCreating(false)} onCreated={handleCreated} />
      )}
    </div>
  )
}

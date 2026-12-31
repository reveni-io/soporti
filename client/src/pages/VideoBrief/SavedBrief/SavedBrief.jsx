import { Link } from 'react-router-dom'
import { useVideo } from '../../../hooks/useVideo/useVideo.js'
import { ROUTES } from '../../../router/constants.js'
import BriefForm from '../BriefForm/BriefForm.jsx'
import './SavedBrief.css'

export default function SavedBrief({ videoId, token, onLogout }) {
  const { video, loading, error } = useVideo(token, videoId, onLogout)

  if (loading) return <p className="saved-brief">Loading the brief…</p>
  if (!video) {
    return (
      <div className="saved-brief">
        <p className="alert alert--error">{error}</p>
        <Link to={ROUTES.VIDEOS}>Back to videos</Link>
      </div>
    )
  }

  return <BriefForm video={video} token={token} onLogout={onLogout} />
}

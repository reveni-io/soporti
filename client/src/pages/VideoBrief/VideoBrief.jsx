import { useAuth } from '../../hooks/useAuth/useAuth.js'
import BriefForm from './BriefForm/BriefForm.jsx'
import SavedBrief from './SavedBrief/SavedBrief.jsx'

export default function VideoBrief({ videoId = null }) {
  const { token, logout } = useAuth()

  if (videoId) return <SavedBrief videoId={videoId} token={token} onLogout={logout} />

  return <BriefForm token={token} onLogout={logout} />
}

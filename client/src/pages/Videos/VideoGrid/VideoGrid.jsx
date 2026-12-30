import VideoCard from './VideoCard/VideoCard.jsx'
import { useVideoLibrary } from '../hooks/useVideoLibrary/useVideoLibrary.js'
import './VideoGrid.css'

export default function VideoGrid({ videos, query, loading, error, token, onLogout }) {
  const { groups, hasMatches } = useVideoLibrary(videos, query)

  if (loading) return <p className="video-grid__status">Loading your videos…</p>
  if (error) return <p className="alert alert--error">{error}</p>
  if (videos.length === 0) {
    return <p className="video-grid__status">No videos yet. Press New video to write the first brief.</p>
  }
  if (!hasMatches) return <p className="video-grid__status">{`No videos match “${query.trim()}”.`}</p>

  return (
    <div className="video-grid">
      {groups.map(group => (
        <VideoGroup key={group.id} group={group} token={token} onLogout={onLogout} />
      ))}
    </div>
  )
}

function VideoGroup({ group, token, onLogout }) {
  const titleId = `video-group-${group.id}`

  return (
    <section className="video-grid__group" aria-labelledby={titleId}>
      <h2 id={titleId} className="video-grid__title">
        {group.title}
      </h2>
      <ul className="video-grid__list">
        {group.items.map(({ video, alsoFormats }) => (
          <VideoCard key={video.id} video={video} alsoFormats={alsoFormats} token={token} onLogout={onLogout} />
        ))}
      </ul>
    </section>
  )
}

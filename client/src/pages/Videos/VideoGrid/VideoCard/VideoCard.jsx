import { useCallback } from 'react'
import { Link } from 'react-router-dom'
import VideoMeta from '../../../../common/VideoMeta/VideoMeta.jsx'
import VideoStatusBadge from '../../../../common/VideoStatusBadge/VideoStatusBadge.jsx'
import ProgressBar from '../../../../common/ProgressBar/ProgressBar.jsx'
import { getVideoThumbnail } from '../../../../services/services.js'
import { useBlobUrl } from '../../../../hooks/useBlobUrl/useBlobUrl.js'
import { ROUTES } from '../../../../router/constants.js'
import { describeVideoDate } from '../../video-date.js'
import './VideoCard.css'

const RUNNING_STATUS = 'running'

export default function VideoCard({ video, alsoFormats, token, onLogout }) {
  const { id, thumbnailVersion } = video
  const loadThumbnail = useCallback(() => getVideoThumbnail(token, id, thumbnailVersion), [token, id, thumbnailVersion])
  const { url } = useBlobUrl(thumbnailVersion == null ? null : loadThumbnail, onLogout)
  const date = describeVideoDate(video, new Date())

  return (
    <li className="video-card">
      <Link className="video-card__link" to={ROUTES.VIDEO.replace(':id', id)}>
        <div className="video-card__thumbnail" aria-hidden="true">
          {url && <img className="video-card__image" src={url} alt="" />}
        </div>
        {video.status === RUNNING_STATUS && <ProgressBar value={video.progress} label={`Progress of ${video.title}`} />}

        <div className="video-card__heading">
          <h3 className="video-card__title">{video.title}</h3>
          <VideoStatusBadge status={video.status} etaSeconds={video.etaSeconds} />
        </div>
        <p className="video-card__meta">
          <VideoMeta format={video.format} durationSeconds={video.durationSeconds} alsoFormats={alsoFormats} />
          <time className="video-card__date" dateTime={date.dateTime}>
            {date.text}
          </time>
        </p>
      </Link>
    </li>
  )
}

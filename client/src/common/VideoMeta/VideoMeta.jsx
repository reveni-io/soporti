import { VIDEO_FORMAT_NAMES } from '../../constants.js'
import './VideoMeta.css'

const NO_FORMATS = []
const FORMAT_LIST = new Intl.ListFormat('en', { type: 'conjunction' })

function describeMeta({ format, durationSeconds, alsoFormats }) {
  const parts = [VIDEO_FORMAT_NAMES[format], `${durationSeconds} s`]

  if (alsoFormats.length === 0) return parts.join(', ')

  const others = alsoFormats.map(other => VIDEO_FORMAT_NAMES[other].toLowerCase())

  return [...parts, `also ${FORMAT_LIST.format(others)}`].join(', ')
}

export default function VideoMeta({ format, durationSeconds, alsoFormats = NO_FORMATS }) {
  return <span className="video-meta">{describeMeta({ format, durationSeconds, alsoFormats })}</span>
}

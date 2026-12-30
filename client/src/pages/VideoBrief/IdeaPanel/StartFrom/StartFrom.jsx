import { useId } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import { VIDEO_START_KINDS } from '../../../../constants.js'
import './StartFrom.css'

const ICON_SIZE = 14
const START_OPTIONS = [
  { kind: VIDEO_START_KINDS.SENTENCE, label: 'A sentence', icon: 'edit' },
  { kind: VIDEO_START_KINDS.PULL_REQUEST, label: 'A pull request', icon: 'pull-request' },
  { kind: VIDEO_START_KINDS.STORY, label: 'A story', icon: 'story' },
]

export default function StartFrom({ selected, isStoryAvailable, onSelect }) {
  const labelId = useId()
  const options = START_OPTIONS.filter(option => isStoryAvailable || option.kind !== VIDEO_START_KINDS.STORY)

  return (
    <div className="start-from" role="group" aria-labelledby={labelId}>
      <span id={labelId} className="start-from__label">
        Start from
      </span>
      {options.map(option => (
        <button
          key={option.kind}
          type="button"
          className="chip chip--pill start-from__option"
          aria-pressed={option.kind === selected}
          onClick={() => onSelect(option.kind)}
        >
          <Icon name={option.icon} size={ICON_SIZE} />
          {option.label}
        </button>
      ))}
    </div>
  )
}

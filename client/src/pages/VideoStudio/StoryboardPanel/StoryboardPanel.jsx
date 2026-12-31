import { useState } from 'react'
import Icon from '../../../common/Icon/Icon.jsx'
import SceneEditor from './SceneEditor/SceneEditor.jsx'
import { sceneStarts, totalSeconds } from '../storyboard-edits.js'
import { formatTimecode } from '../format-timecode.js'
import { STORYBOARD_SAVE_STATUS, VIDEO_FORMAT_NAMES, VIDEO_STAGES } from '../../../constants.js'
import './StoryboardPanel.css'

const READ_ONLY_NOTES = {
  [VIDEO_STAGES.DRAFTING]: 'Soporti is drafting the storyboard again. You can edit it once the new one is ready.',
  [VIDEO_STAGES.PRODUCTION]: 'The video was made from this storyboard, so it can no longer be changed here.',
}
const NOTICE_TEXTS = {
  missingImages: 'Not in the repos or the attachments, so the video shows the name as text:',
  missingLibraries: 'Their code is not in the repos of the brief, so Soporti guessed how they look:',
  longNarrations: 'Their voiceover takes longer to say than the scene lasts. Shorten it or give them more time:',
}
const NOTICE_ACTION_LABELS = { missingImages: 'Attach a logo', missingLibraries: 'Add the repo' }
const ALERT_ICON_SIZE = 16

function describeLength(total, asked) {
  if (total === asked) return `${total} s, as you asked`

  return `${total} s of the ${asked} you asked for`
}

export default function StoryboardPanel({
  video,
  editor,
  voice,
  canGenerate,
  onGenerate,
  onAddRepo,
  onAttachFiles,
  canAttachFiles = true,
}) {
  const { scenes, isEditable } = editor
  const [selectedId, setSelectedId] = useState(null)
  const selected = scenes.find(scene => scene.id === selectedId) ?? scenes[0]
  const total = totalSeconds(scenes)
  const noticeActions = {
    missingImages: { onClick: onAttachFiles, disabled: !canAttachFiles },
    missingLibraries: { onClick: onAddRepo, disabled: false },
  }

  return (
    <div className="storyboard-panel">
      <div className="storyboard-panel__top">
        <h2 className="storyboard-panel__title">Check every scene first</h2>
        <p className="storyboard-panel__facts">
          <span>{describeLength(total, video.brief.durationSeconds)}</span>
          <span>{`${VIDEO_FORMAT_NAMES[video.brief.format]} ${video.brief.format}`}</span>
          <span>{`♪ ${video.storyboard.music.style}, ${video.storyboard.music.bpm} bpm`}</span>
        </p>
        {isEditable && (
          <button
            type="button"
            className="btn btn--primary storyboard-panel__generate"
            disabled={!canGenerate}
            onClick={() => onGenerate()}
          >
            Generate video
          </button>
        )}
      </div>

      {!isEditable && <p className="note">{READ_ONLY_NOTES[video.stage]}</p>}
      {isEditable && <StoryboardNotices notices={video.storyboardNotices} actions={noticeActions} />}
      <SaveStatus status={editor.status} error={editor.error} onRetry={editor.flush} />

      <section className="card storyboard-panel__scene" aria-label="Selected scene">
        <SceneFrame scene={selected} format={video.brief.format} />
        <SceneEditor
          scenes={scenes}
          scene={selected}
          mainRepo={video.brief.repos[0]}
          isEditable={isEditable}
          isBusy={editor.isBusy}
          voice={video.brief.voiceover === true ? voice : null}
          onEdit={editor.edit}
          onSelect={setSelectedId}
        />
      </section>

      <SceneStrip scenes={scenes} selectedId={selected.id} format={video.brief.format} onSelect={setSelectedId} />
    </div>
  )
}

function StoryboardNotices({ notices, actions }) {
  const rows = Object.entries(NOTICE_TEXTS)
    .map(([field, text]) => ({ field, text, names: notices?.[field] ?? [], action: actions[field] }))
    .filter(row => row.names.length > 0)

  if (rows.length === 0) return null

  return (
    <section className="alert alert--warning storyboard-panel__notices" aria-label="Before you generate">
      {rows.map(row => (
        <p key={row.field} className="storyboard-panel__notice">
          <Icon name="alert" size={ALERT_ICON_SIZE} />
          <span className="storyboard-panel__notice-text">
            {row.text} <span className="storyboard-panel__names">{row.names.join(', ')}</span>
          </span>
          {row.action && (
            <button
              type="button"
              className="btn btn--secondary btn--sm storyboard-panel__notice-action"
              disabled={row.action.disabled}
              onClick={() => row.action.onClick()}
            >
              {NOTICE_ACTION_LABELS[row.field]}
            </button>
          )}
        </p>
      ))}
    </section>
  )
}

function SaveStatus({ status, error, onRetry }) {
  if (status === STORYBOARD_SAVE_STATUS.FAILED) {
    return (
      <div className="alert alert--error storyboard-panel__save" role="alert">
        <span>Your last change is not saved yet: {error}</span>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => onRetry()}>
          Try again
        </button>
      </div>
    )
  }

  return (
    <p className="storyboard-panel__saved" role="status">
      {status === STORYBOARD_SAVE_STATUS.SAVING && 'Saving…'}
      {status === STORYBOARD_SAVE_STATUS.SAVED && 'All changes saved'}
    </p>
  )
}

function SceneFrame({ scene, format, isSmall = false }) {
  return (
    <div
      className={`storyboard-panel__frame${isSmall ? ' storyboard-panel__frame--small' : ''}`}
      style={{ aspectRatio: format.replace(':', ' / ') }}
    >
      <p className="storyboard-panel__frame-text">{scene.onScreenText}</p>
      {!isSmall && <p className="storyboard-panel__frame-visual">{scene.visual}</p>}
    </div>
  )
}

function SceneStrip({ scenes, selectedId, format, onSelect }) {
  const starts = sceneStarts(scenes)

  return (
    <ol className="storyboard-panel__strip" aria-label="Scenes">
      {scenes.map((scene, index) => (
        <li key={scene.id} className="storyboard-panel__pick-item">
          <button
            type="button"
            className="storyboard-panel__pick"
            aria-pressed={scene.id === selectedId}
            aria-label={`${index + 1}. ${scene.title}, from ${formatTimecode(starts[index])}`}
            onClick={() => onSelect(scene.id)}
          >
            <span aria-hidden="true" className="storyboard-panel__pick-frame">
              <SceneFrame scene={scene} format={format} isSmall />
            </span>
            <span className="storyboard-panel__pick-label" aria-hidden="true">
              <span className="storyboard-panel__pick-number">{index + 1}</span>
              <span className="storyboard-panel__pick-title">{scene.title}</span>
              <span className="storyboard-panel__pick-start">{formatTimecode(starts[index])}</span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  )
}

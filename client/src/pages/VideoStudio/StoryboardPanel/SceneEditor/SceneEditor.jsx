import { useId, useRef } from 'react'
import { flushSync } from 'react-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import {
  canRemoveScene,
  canStepDuration,
  moveScene,
  removeScene,
  setSceneNarration,
  setSceneText,
  stepDuration,
} from '../../storyboard-edits.js'
import { VIDEO_NARRATION_MAX_LENGTH, VIDEO_SCENE_TEXT_MAX_LENGTH } from '../../../../constants.js'
import './SceneEditor.css'

const ICON_SIZE = 18
const LISTEN_ICON_SIZE = 16
const TEXT_ROWS = 3
const MEASURING_NARRATION = 'Working out how long it takes to say...'

function describeSource(source, mainRepo) {
  return source.repo === mainRepo ? source.path : `${source.repo}/${source.path}`
}

function describeFit(scene) {
  if (!scene.narration.trim()) return 'No voice in this scene.'
  if (scene.narrationSeconds === null) return MEASURING_NARRATION
  if (isLongNarration(scene)) {
    return `It takes about ${scene.narrationSeconds} s to say. Shorten it or give the scene more time.`
  }

  return `It takes about ${scene.narrationSeconds} s to say, and the scene lasts ${scene.durationSeconds} s.`
}

function isLongNarration(scene) {
  return Boolean(scene.narration.trim()) && scene.narrationSeconds > scene.durationSeconds
}

export default function SceneEditor({ scenes, scene, mainRepo, isEditable, isBusy = false, voice, onEdit, onSelect }) {
  const heading = useRef(null)
  const earlier = useRef(null)
  const later = useRef(null)
  const index = scenes.indexOf(scene)
  const isFirst = index === 0
  const isLast = index === scenes.length - 1

  function handleMove(offset) {
    flushSync(() => onEdit(current => moveScene(current, scene.id, offset)))

    if (offset < 0 && index + offset === 0) later.current?.focus()
    if (offset > 0 && index + offset === scenes.length - 1) earlier.current?.focus()
  }

  function handleRemove() {
    const neighbour = scenes[index + 1] ?? scenes[index - 1]

    flushSync(() => {
      onEdit(current => removeScene(current, scene.id))
      onSelect(neighbour.id)
    })
    heading.current?.focus()
  }

  return (
    <fieldset className="scene-editor" disabled={isBusy}>
      <div className="scene-editor__heading">
        <h3 className="scene-editor__title" ref={heading} tabIndex={-1}>
          {index + 1}. {scene.title}
        </h3>
        {isEditable && (
          <>
            <button
              ref={earlier}
              type="button"
              className="icon-btn"
              aria-label="Move the scene earlier"
              disabled={isFirst}
              onClick={() => handleMove(-1)}
            >
              <Icon name="arrow-left" size={ICON_SIZE} />
            </button>
            <button
              ref={later}
              type="button"
              className="icon-btn"
              aria-label="Move the scene later"
              disabled={isLast}
              onClick={() => handleMove(1)}
            >
              <Icon name="arrow-right" size={ICON_SIZE} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label="Delete the scene"
              disabled={!canRemoveScene(scenes, scene.id)}
              onClick={handleRemove}
            >
              <Icon name="trash" size={ICON_SIZE} />
            </button>
          </>
        )}
      </div>

      <SceneText scene={scene} isEditable={isEditable} onEdit={onEdit} />
      {voice && <SceneVoiceover scene={scene} isEditable={isEditable} voice={voice} onEdit={onEdit} />}
      <SceneDuration scenes={scenes} scene={scene} isEditable={isEditable} onEdit={onEdit} />

      <SceneSources sources={scene.sources ?? []} mainRepo={mainRepo} />
    </fieldset>
  )
}

function SceneSources({ sources, mainRepo }) {
  if (sources.length === 0) {
    return (
      <div className="scene-editor__field">
        <span className="scene-editor__label">Drawn from</span>
        <p className="scene-editor__muted">No product screen</p>
      </div>
    )
  }

  return (
    <div className="scene-editor__field">
      <span className="scene-editor__label">Drawn from</span>
      <ul className="scene-editor__sources">
        {sources.map(source => (
          <li key={`${source.repo}/${source.path}`}>{describeSource(source, mainRepo)}</li>
        ))}
      </ul>
    </div>
  )
}

function SceneText({ scene, isEditable, onEdit }) {
  function handleChange(event) {
    const text = event.target.value

    onEdit(current => setSceneText(current, scene.id, text))
  }

  if (!isEditable) {
    return (
      <div className="scene-editor__field">
        <span className="scene-editor__label">Text on screen</span>
        <p className="scene-editor__text">{scene.onScreenText}</p>
      </div>
    )
  }

  return (
    <label className="scene-editor__field">
      <span className="scene-editor__label">Text on screen</span>
      <textarea
        className="textarea"
        rows={TEXT_ROWS}
        maxLength={VIDEO_SCENE_TEXT_MAX_LENGTH}
        value={scene.onScreenText}
        onChange={handleChange}
      />
    </label>
  )
}

function SceneVoiceover({ scene, isEditable, voice, onEdit }) {
  const labelId = useId()
  const isActive = voice.playingId === scene.id || voice.loadingId === scene.id
  const isEmpty = !scene.narration.trim()
  const error = voice.errorId === scene.id ? voice.error : null

  function handleChange(event) {
    const narration = event.target.value

    onEdit(current => setSceneNarration(current, scene.id, narration))
  }

  return (
    <div className="scene-editor__field">
      <div className="scene-editor__voice-head">
        <span id={labelId} className="scene-editor__label">
          Voiceover
        </span>
        <button
          type="button"
          className="btn btn--secondary btn--sm scene-editor__listen"
          disabled={isEmpty && !isActive}
          onClick={() => voice.toggle(scene.id)}
        >
          <Icon name={isActive ? 'volume-off' : 'volume'} size={LISTEN_ICON_SIZE} />
          {isActive ? 'Stop' : 'Listen'}
        </button>
      </div>
      {isEditable ? (
        <textarea
          aria-labelledby={labelId}
          className="textarea"
          rows={TEXT_ROWS}
          maxLength={VIDEO_NARRATION_MAX_LENGTH}
          value={scene.narration}
          onChange={handleChange}
        />
      ) : (
        <p className="scene-editor__text">{scene.narration}</p>
      )}
      <p className={`scene-editor__fit${isLongNarration(scene) ? ' scene-editor__fit--long' : ''}`} role="status">
        {describeFit(scene)}
      </p>
      {error && <p className="alert alert--error">{error}</p>}
    </div>
  )
}

function SceneDuration({ scenes, scene, isEditable, onEdit }) {
  function handleStep(direction) {
    onEdit(current => stepDuration(current, scene.id, direction))
  }

  return (
    <div className="scene-editor__duration">
      <span className="scene-editor__label">Duration</span>
      <div className="scene-editor__stepper">
        {isEditable && (
          <button
            type="button"
            className="icon-btn"
            aria-label="One second less"
            disabled={!canStepDuration(scenes, scene.id, -1)}
            onClick={() => handleStep(-1)}
          >
            −
          </button>
        )}
        <output className="scene-editor__seconds">{scene.durationSeconds} s</output>
        {isEditable && (
          <button
            type="button"
            className="icon-btn"
            aria-label="One second more"
            disabled={!canStepDuration(scenes, scene.id, 1)}
            onClick={() => handleStep(1)}
          >
            <Icon name="plus" size={ICON_SIZE} />
          </button>
        )}
      </div>
    </div>
  )
}

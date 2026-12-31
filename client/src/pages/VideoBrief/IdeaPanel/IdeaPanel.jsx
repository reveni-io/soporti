import { useId, useRef } from 'react'
import Icon from '../../../common/Icon/Icon.jsx'
import AttachmentField from '../../../common/AttachmentField/AttachmentField.jsx'
import StartFrom from './StartFrom/StartFrom.jsx'
import { useStartKind } from '../hooks/useStartKind/useStartKind.js'
import { VIDEO_START_KINDS } from '../../../constants.js'
import './IdeaPanel.css'

const IDEA_PLACEHOLDERS = {
  [VIDEO_START_KINDS.SENTENCE]:
    'e.g. How a customer sets up an email template, from the editor to the first email sent.',
  [VIDEO_START_KINDS.PULL_REQUEST]: 'Paste the link of a pull request, and add what to focus on if you like.',
}
const IDEA_ROWS = 3
const IDEA_MAX_LENGTH = 4000
const SOURCE_ICON_SIZE = 20
const TOOL_LIST_FORMAT = new Intl.ListFormat('en', { type: 'disjunction' })
const UNNAMED_STORY = 'story'

function describeStoryTools(storyTools) {
  if (storyTools.length === 0) return null

  return `${TOOL_LIST_FORMAT.format(storyTools)} story`
}

function submitText(isSaving, saveLabel) {
  if (saveLabel) return isSaving ? 'Saving…' : saveLabel

  return isSaving ? 'Creating…' : 'Create storyboard'
}

function placeholderFor(kind, storyName) {
  if (kind === VIDEO_START_KINDS.STORY) {
    return `Paste the link of a ${storyName ?? UNNAMED_STORY}, and add what to focus on if you like.`
  }

  return IDEA_PLACEHOLDERS[kind]
}

export default function IdeaPanel({
  idea,
  source,
  storyTools,
  error,
  isSaving,
  saveLabel = null,
  isSaveBlocked = false,
  notice = null,
  uploads,
  token,
  onIdeaChange,
  onIdeaPaste,
}) {
  const headingId = useId()
  const errorId = useId()
  const ideaRef = useRef(null)
  const storyName = describeStoryTools(storyTools)
  const { startKind, selectStartKind } = useStartKind({
    sourceKind: source?.kind ?? null,
    isStoryAvailable: Boolean(storyName),
  })
  const linkKinds = storyName ? `a pull request or a ${storyName}` : 'a pull request'

  function handleStartSelect(kind) {
    selectStartKind(kind)
    ideaRef.current.focus()
  }

  function handleIdeaPaste(event) {
    onIdeaPaste(event.clipboardData.getData('text'))
  }

  return (
    <section className="idea-panel" aria-labelledby={headingId}>
      <div className="idea-panel__intro">
        <h2 id={headingId} className="idea-panel__heading">
          What do you want to show?
        </h2>
        <p className="idea-panel__lead">
          Say it in one sentence, or paste the link of {linkKinds}. Soporti fills in the rest, and you can change any of
          it.
        </p>
      </div>

      {notice}

      <div className={`card idea-panel__box${error ? ' idea-panel__box--invalid' : ''}`}>
        <textarea
          ref={ideaRef}
          className="idea-panel__idea"
          rows={IDEA_ROWS}
          maxLength={IDEA_MAX_LENGTH}
          placeholder={placeholderFor(startKind, storyName)}
          value={idea}
          aria-labelledby={headingId}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={event => onIdeaChange(event.target.value)}
          onPaste={handleIdeaPaste}
        />
        {source && <SourceCard source={source} />}
        {error && (
          <p id={errorId} className="idea-panel__error">
            {error}
          </p>
        )}

        <AttachmentField
          attachments={uploads.attachments}
          isUploading={uploads.isUploading}
          error={uploads.error}
          token={token}
          onAddFiles={uploads.addFiles}
          onRemove={uploads.removeAttachment}
        >
          <button
            type="submit"
            className="btn btn--primary idea-panel__submit"
            disabled={isSaving || uploads.isUploading || isSaveBlocked}
          >
            {submitText(isSaving, saveLabel)}
            {!saveLabel && <Icon name="arrow-right" />}
          </button>
        </AttachmentField>
      </div>

      {!saveLabel && (
        <StartFrom selected={startKind} isStoryAvailable={Boolean(storyName)} onSelect={handleStartSelect} />
      )}
    </section>
  )
}

function SourceCard({ source }) {
  if (source.kind === VIDEO_START_KINDS.STORY) return <StoryCard story={source} />

  return <PullRequestCard pullRequest={source} />
}

function StoryCard({ story }) {
  return (
    <div className="idea-panel__source" role="status">
      <Icon name="story" size={SOURCE_ICON_SIZE} />
      <div className="idea-panel__source-text">
        <p className="idea-panel__source-title">{story.title}</p>
        <p className="idea-panel__source-hint">
          Soporti uses the title, the description and the tasks of the {story.toolName} story.
        </p>
      </div>
    </div>
  )
}

function PullRequestCard({ pullRequest }) {
  return (
    <div className="idea-panel__source" role="status">
      <Icon name="pull-request" size={SOURCE_ICON_SIZE} />
      <div className="idea-panel__source-text">
        <p className="idea-panel__source-title">
          {pullRequest.title}{' '}
          <span className="idea-panel__source-ref">
            {pullRequest.repo} #{pullRequest.number}
          </span>
        </p>
        <p className="idea-panel__source-hint">
          Soporti reads the branch <span className="idea-panel__source-ref">{pullRequest.branch}</span>, so the video
          shows what is not merged yet.
        </p>
      </div>
    </div>
  )
}

import { useRef } from 'react'
import AttachmentChip from '../../../../common/AttachmentChip/AttachmentChip.jsx'
import Icon from '../../../../common/Icon/Icon.jsx'
import Snowfall from '../../../../common/Snowfall/Snowfall.jsx'
import BotMentionMenu from '../../BotMentionMenu/BotMentionMenu.jsx'
import SkillMenu from '../../SkillMenu/SkillMenu.jsx'
import { useFileDrop } from '../../hooks/useFileDrop/useFileDrop.js'
import { useSnowfall } from '../../hooks/useSnowfall/useSnowfall.js'
import { ATTACHMENT_ACCEPT, MAX_ATTACHMENTS } from '../../../../constants.js'
import './ChatComposer.css'

const DROP_HINT = 'Drop your files to attach them'
const ATTACH_HINT = 'Attach a PDF, Word, Excel or CSV file, or an image'
const DISCLAIMER = 'Soporti has read-only access to the connected tools. It does not execute code or make changes.'
const ASK_PLACEHOLDER = 'Ask Soporti anything...'
const RESPONDING_PLACEHOLDER = 'Soporti is responding...'
const NO_SOURCES_PLACEHOLDER = 'Select a source first...'
const TEXTAREA_ROWS = 2
const SOURCES_ICON_SIZE = 14
const VOICE_HINT = 'Talk to Soporti'

function resolvePlaceholder(isLoading, hasSourcesSelected) {
  if (!hasSourcesSelected) return NO_SOURCES_PLACEHOLDER
  if (isLoading) return RESPONDING_PLACEHOLDER

  return ASK_PLACEHOLDER
}

export default function ChatComposer({
  input,
  textareaRef,
  highlightRef,
  commandPrefix,
  canSend,
  menuOpen,
  skillGroups,
  menuIndex,
  mentionMenu,
  onChange,
  onKeyDown,
  onSubmit,
  onSelectSkill,
  onSelectionChange,
  onBlur,
  onScroll,
  isLoading,
  hasSourcesSelected,
  onStop,
  attachments,
  attachmentError,
  isUploadingAttachment,
  onAttachFiles,
  onRemoveAttachment,
  token,
  sourcesLabel,
  onOpenSources,
  onStartVoice = null,
}) {
  const fileInputRef = useRef(null)
  const { isSnowing, toggleSnowfall } = useSnowfall()
  const isInputLocked = isLoading || !hasSourcesSelected
  const canAttach = !isLoading && !isUploadingAttachment && hasSourcesSelected && attachments.length < MAX_ATTACHMENTS
  const { isDraggingFiles, dropProps } = useFileDrop(onAttachFiles, canAttach)

  function handleFilesSelected(event) {
    onAttachFiles(event.target.files)
    event.target.value = ''
  }

  function handlePaste(event) {
    const files = [...(event.clipboardData?.files ?? [])]
    if (files.length === 0) return

    event.preventDefault()
    if (canAttach) onAttachFiles(files)
  }

  return (
    <form className={`composer${isDraggingFiles ? ' composer--dropping' : ''}`} onSubmit={onSubmit} {...dropProps}>
      {attachmentError && <p className="alert alert--error composer__error">{attachmentError}</p>}

      <div className={`composer__card${isInputLocked ? ' composer__card--locked' : ''}`}>
        {isSnowing && <Snowfall draftLength={input.length} />}
        {menuOpen && (
          <SkillMenu
            className="composer__skill-menu"
            groups={skillGroups}
            activeIndex={menuIndex}
            onSelect={onSelectSkill}
          />
        )}
        {mentionMenu.isOpen && (
          <BotMentionMenu
            className="composer__mention-menu"
            bots={mentionMenu.bots}
            activeIndex={mentionMenu.activeIndex}
            onSelect={mentionMenu.onSelect}
          />
        )}
        {isDraggingFiles && <p className="composer__drop-hint">{DROP_HINT}</p>}

        {attachments.length > 0 && (
          <ul className="composer__attachments">
            {attachments.map((attachment, index) => (
              <AttachmentChip
                key={`${attachment.name}-${index}`}
                attachment={attachment}
                token={token}
                onRemove={() => onRemoveAttachment(index)}
              />
            ))}
          </ul>
        )}

        <div className="composer__field">
          {commandPrefix && (
            <div className="composer__highlight" ref={highlightRef} aria-hidden="true">
              <span className="composer__command">{commandPrefix}</span>
              {input.slice(commandPrefix.length)}
            </div>
          )}
          <textarea
            ref={textareaRef}
            className={`composer__input${commandPrefix ? ' composer__input--overlaid' : ''}`}
            value={input}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onSelect={onSelectionChange}
            onBlur={onBlur}
            onScroll={onScroll}
            onPaste={handlePaste}
            placeholder={resolvePlaceholder(isLoading, hasSourcesSelected)}
            rows={TEXTAREA_ROWS}
            disabled={isInputLocked}
          />
        </div>

        <div className="composer__toolbar">
          <input
            ref={fileInputRef}
            type="file"
            className="composer__file-input"
            accept={ATTACHMENT_ACCEPT}
            multiple
            aria-label="Attach files"
            onChange={handleFilesSelected}
          />
          <button
            type="button"
            className="composer__btn composer__btn--attach"
            onClick={() => fileInputRef.current?.click()}
            disabled={!canAttach}
            title={ATTACH_HINT}
            aria-label={ATTACH_HINT}
          >
            <Icon name="paperclip" size={17} strokeWidth={1.7} />
          </button>

          <button
            type="button"
            className="composer__btn composer__btn--snowfall"
            aria-label="Snowfall"
            aria-pressed={isSnowing}
            title={isSnowing ? 'Hide snowfall' : 'Show snowfall'}
            onClick={toggleSnowfall}
          >
            <Icon name="snowflake" size={18} strokeWidth={1.8} />
          </button>

          {onOpenSources && <SourcesChip label={sourcesLabel} onClick={onOpenSources} />}

          {onStartVoice && (
            <button
              type="button"
              className="composer__btn composer__btn--voice"
              onClick={onStartVoice}
              disabled={isInputLocked}
              title={VOICE_HINT}
              aria-label={VOICE_HINT}
            >
              <Icon name="audio-lines" size={17} strokeWidth={1.9} />
            </button>
          )}

          {isLoading ? (
            <button
              type="button"
              className="composer__btn composer__btn--stop"
              onClick={onStop}
              title="Stop"
              aria-label="Stop"
            >
              <Icon name="square" size={14} strokeWidth={0} />
            </button>
          ) : (
            <button
              type="submit"
              className="composer__btn composer__btn--send"
              disabled={!canSend}
              title="Send"
              aria-label="Send"
            >
              <Icon name="arrow-up" size={17} strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>

      <p className="composer__disclaimer">{DISCLAIMER}</p>
    </form>
  )
}

function SourcesChip({ label, onClick }) {
  return (
    <button type="button" className="composer__sources" onClick={onClick} aria-label={`Sources and profile: ${label}`}>
      <Icon name="sliders" size={SOURCES_ICON_SIZE} className="composer__sources-icon" />
      <span className="composer__sources-label">{label}</span>
      <Icon name="chevron-down" size={SOURCES_ICON_SIZE} />
    </button>
  )
}

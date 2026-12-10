import Icon from '../../../../common/Icon/Icon.jsx'
import { ACTION_SAVE } from '../../hooks/useScheduleActions/useScheduleActions.js'
import { formatMoment } from '../run-times.js'
import './EditorSaveBar.css'

const SAVED_ICON_SIZE = 16
const APPLE_PLATFORM_RE = /Mac|iPhone|iPad/
const SAVE_SHORTCUT_LABEL = APPLE_PLATFORM_RE.test(navigator.userAgent) ? '⌘S' : 'Ctrl+S'

export default function EditorSaveBar({ editor, schedule }) {
  if (editor.isDirty) return <UnsavedBar editor={editor} />
  if (editor.isSavedNoticeVisible) return <SavedNotice schedule={schedule} />

  return null
}

function UnsavedBar({ editor }) {
  const isSaving = editor.pending === ACTION_SAVE

  return (
    <div className="editor-save-bar" role="status">
      <span className="editor-save-bar__dot" aria-hidden="true" />
      <span className="editor-save-bar__title">Unsaved changes</span>
      <span className="editor-save-bar__text">{editor.problem ?? 'The next run still uses the saved version.'}</span>
      <button type="button" className="btn btn--secondary btn--sm" onClick={editor.discard} disabled={isSaving}>
        Discard
      </button>
      <button
        type="button"
        className="btn btn--primary btn--sm"
        onClick={editor.save}
        disabled={Boolean(editor.problem) || isSaving}
      >
        {isSaving ? 'Saving…' : 'Save changes'}
        <kbd className="editor-save-bar__kbd">{SAVE_SHORTCUT_LABEL}</kbd>
      </button>
    </div>
  )
}

function SavedNotice({ schedule }) {
  const detail = schedule.paused
    ? 'paused, it will not run'
    : `next run ${formatMoment(schedule.nextRunAt, { timezone: schedule.timezone })}`

  return (
    <div className="editor-save-bar editor-save-bar--saved" role="status">
      <Icon name="check" size={SAVED_ICON_SIZE} />
      <span className="editor-save-bar__title">Saved</span>
      <span className="editor-save-bar__text">· {detail}</span>
    </div>
  )
}

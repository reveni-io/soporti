import { Link } from 'react-router-dom'
import DeleteControl from '../../../../../common/DeleteControl/DeleteControl.jsx'
import Icon from '../../../../../common/Icon/Icon.jsx'
import { ROUTES } from '../../../../../router/constants.js'
import { ACTION_DELETE, ACTION_PAUSE, ACTION_RUN } from '../../../hooks/useScheduleActions/useScheduleActions.js'
import { formatMoment } from '../../run-times.js'
import { STATUS_FAILING, STATUS_PAUSED, STATUS_RUNNING, scheduleStatus } from '../../schedule-status.js'
import './EditorTopbar.css'

const BACK_ICON_SIZE = 20
const ACTION_ICON_SIZE = 12
const DEFAULT_BACK_LABEL = 'Back to the scheduled queries'

function pillText(schedule, status) {
  if (status === STATUS_RUNNING) return 'Running now…'
  if (status === STATUS_PAUSED) return 'Paused · it will not run until you resume it'

  const next = `Next run ${formatMoment(schedule.nextRunAt, { timezone: schedule.timezone })}`
  return status === STATUS_FAILING ? `Last run failed · ${next}` : next
}

function runLabel({ isRunning, isDirty }) {
  if (isRunning) return 'Running…'

  return isDirty ? 'Save and run' : 'Run now'
}

export default function EditorTopbar({
  schedule,
  editor,
  onShare,
  backTo = ROUTES.SCHEDULES,
  backLabel = DEFAULT_BACK_LABEL,
  children,
}) {
  const status = scheduleStatus(schedule)
  const isRunning = schedule.running || editor.pending === ACTION_RUN
  const isBusy = editor.pending !== null

  return (
    <header className="schedule-page__topbar editor-topbar">
      <Link className="page-back schedule-page__back" to={backTo} aria-label={backLabel}>
        <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
      </Link>
      <span className={`editor-topbar__pill editor-topbar__pill--${status}`}>
        <span className="editor-topbar__dot" aria-hidden="true" />
        <span className="editor-topbar__pill-text">{pillText(schedule, status)}</span>
      </span>
      <div className="editor-topbar__actions">
        <label className="editor-topbar__switch-label">
          <button
            type="button"
            role="switch"
            className="editor-topbar__switch"
            aria-checked={!schedule.paused}
            aria-label="Active"
            disabled={editor.pending === ACTION_PAUSE}
            onClick={editor.togglePaused}
          >
            <span className="editor-topbar__knob" />
          </button>
          <span aria-hidden="true">{schedule.paused ? 'Paused' : 'Active'}</span>
        </label>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          disabled={isRunning || isBusy || Boolean(editor.problem)}
          onClick={editor.runNow}
        >
          {isRunning ? (
            <span className="editor-topbar__spinner" aria-hidden="true" />
          ) : (
            <Icon name="play" size={ACTION_ICON_SIZE} />
          )}
          {runLabel({ isRunning, isDirty: editor.isDirty })}
        </button>
        {children}
        {schedule.isOwner && (
          <>
            <button type="button" className="btn btn--secondary btn--sm" onClick={onShare}>
              <Icon name="share" size={ACTION_ICON_SIZE} />
              Share
            </button>
            <DeleteControl
              label="Delete"
              question="Delete this scheduled query?"
              busy={editor.pending === ACTION_DELETE}
              onDelete={editor.remove}
            />
          </>
        )}
      </div>
    </header>
  )
}

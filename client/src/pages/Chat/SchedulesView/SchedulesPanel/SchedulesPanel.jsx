import { NavLink, generatePath } from 'react-router-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import SharedElement from '../../../../common/SharedElement/SharedElement.jsx'
import { MAX_SCHEDULES } from '../../../../constants.js'
import { ROUTES } from '../../../../router/constants.js'
import SidebarToggles from '../../SidebarToggles/SidebarToggles.jsx'
import { formatNextRunShort } from '../run-times.js'
import { scheduleName } from '../schedule-draft.js'
import {
  STATUS_ACTIVE,
  STATUS_FAILING,
  STATUS_PAUSED,
  describeRow,
  scheduleStatus,
  sharedWithLabel,
} from '../schedule-status.js'
import './SchedulesPanel.css'

const NEW_ICON_SIZE = 14
const TILE_ICON_SIZE = 16
const SHARED_ICON_SIZE = 12
const SELECTION_TRANSITION_NAME = 'schedules-panel-selection'
const LIMIT_REACHED = `You can have up to ${MAX_SCHEDULES} scheduled queries. Delete one to make room.`
const STATUS_ICONS = {
  [STATUS_ACTIVE]: 'clock',
  [STATUS_PAUSED]: 'pause',
  [STATUS_FAILING]: 'alert',
}

function rowClassName({ isActive }) {
  return isActive ? 'schedules-panel__row schedules-panel__row--active' : 'schedules-panel__row'
}

function schedulePath(schedule) {
  return generatePath(ROUTES.SCHEDULE, { scheduleId: String(schedule.id) })
}

export default function SchedulesPanel({
  schedules,
  loading,
  error,
  unsavedIds,
  isEditorOpen,
  onCreate,
  isSidebarCollapsed,
  onOpenSidebar,
  onExpandSidebar,
}) {
  const ownSchedules = schedules.filter(schedule => schedule.isOwner)
  const isFull = ownSchedules.length >= MAX_SCHEDULES
  const className = isEditorOpen ? 'schedules-panel schedules-panel--editor-open' : 'schedules-panel'

  return (
    <section className={className}>
      <header className="schedules-panel__header">
        <SidebarToggles
          isSidebarCollapsed={isSidebarCollapsed}
          onOpenSidebar={onOpenSidebar}
          onExpandSidebar={onExpandSidebar}
        />
        <h2 className="schedules-panel__title">Scheduled queries</h2>
        <button
          type="button"
          className="btn btn--primary btn--sm schedules-panel__new"
          onClick={onCreate}
          disabled={isFull}
          title={isFull ? LIMIT_REACHED : undefined}
        >
          <Icon name="plus" size={NEW_ICON_SIZE} />
          New
        </button>
      </header>

      <ScheduleList schedules={schedules} loading={loading} error={error} unsavedIds={unsavedIds} />
    </section>
  )
}

function ScheduleList({ schedules, loading, error, unsavedIds }) {
  if (loading) return <p className="schedules-panel__status">Loading…</p>
  if (error && schedules.length === 0) {
    return (
      <p className="alert alert--error schedules-panel__error" role="alert">
        {error}
      </p>
    )
  }
  if (schedules.length === 0) return <p className="schedules-panel__status">No scheduled queries yet.</p>

  const ownSchedules = schedules.filter(schedule => schedule.isOwner)
  const sharedSchedules = schedules.filter(schedule => !schedule.isOwner)

  return (
    <>
      {ownSchedules.length > 0 && (
        <p className="schedules-panel__count">
          {ownSchedules.length} of {MAX_SCHEDULES} · sorted by next run
        </p>
      )}
      <nav className="schedules-panel__list" aria-label="Scheduled queries">
        {ownSchedules.length > 0 && <ScheduleItems schedules={ownSchedules} unsavedIds={unsavedIds} />}
        {sharedSchedules.length > 0 && (
          <>
            <h3 className="schedules-panel__group">Shared with you</h3>
            <ScheduleItems schedules={sharedSchedules} unsavedIds={unsavedIds} />
          </>
        )}
      </nav>
    </>
  )
}

function ScheduleItems({ schedules, unsavedIds }) {
  return (
    <ul className="schedules-panel__items">
      {schedules.map(schedule => (
        <li key={schedule.id}>
          <NavLink className={rowClassName} to={schedulePath(schedule)}>
            {({ isActive }) => (
              <ScheduleRow
                schedule={schedule}
                isActive={isActive}
                isUnsaved={unsavedIds.includes(String(schedule.id))}
              />
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

function StatusTile({ status }) {
  const icon = STATUS_ICONS[status]

  return (
    <span className={`schedules-panel__tile schedules-panel__tile--${status}`} aria-hidden="true">
      {icon ? <Icon name={icon} size={TILE_ICON_SIZE} /> : <span className="schedules-panel__spinner" />}
    </span>
  )
}

function ScheduleRow({ schedule, isActive, isUnsaved }) {
  const status = scheduleStatus(schedule)
  const showsNextRun = status === STATUS_ACTIVE || status === STATUS_FAILING

  return (
    <>
      {isActive && (
        <SharedElement name={SELECTION_TRANSITION_NAME}>
          <span className="schedules-panel__selection" aria-hidden="true" />
        </SharedElement>
      )}
      <StatusTile status={status} />
      <span className="schedules-panel__text">
        <span className="schedules-panel__name">{scheduleName(schedule)}</span>
        <span className={`schedules-panel__sub schedules-panel__sub--${status}`}>{describeRow(schedule)}</span>
        {!schedule.isOwner && <span className="schedules-panel__owner">by {schedule.ownerName}</span>}
      </span>
      <span className="schedules-panel__meta">
        {isUnsaved && <span className="schedules-panel__unsaved" role="img" aria-label="Unsaved changes" />}
        {schedule.isOwner && schedule.sharedCount > 0 && (
          <span className="schedules-panel__shared" role="img" aria-label={sharedWithLabel(schedule.sharedCount)}>
            <Icon name="users" size={SHARED_ICON_SIZE} />
          </span>
        )}
        {showsNextRun && (
          <span className="schedules-panel__when">
            {formatNextRunShort(schedule.nextRunAt, { timezone: schedule.timezone })}
          </span>
        )}
      </span>
    </>
  )
}

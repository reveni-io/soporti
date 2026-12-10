import { generatePath } from 'react-router-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import { MAX_SCHEDULES } from '../../../../constants.js'
import { ROUTES } from '../../../../router/constants.js'
import SidebarToggles from '../../SidebarToggles/SidebarToggles.jsx'
import ScheduleItems from '../ScheduleItems/ScheduleItems.jsx'
import './SchedulesPanel.css'

const NEW_ICON_SIZE = 14
const SELECTION_TRANSITION_NAME = 'schedules-panel-selection'
const LIMIT_REACHED = `You can have up to ${MAX_SCHEDULES} scheduled queries. Delete one to make room.`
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
        {ownSchedules.length > 0 && (
          <ScheduleItems
            schedules={ownSchedules}
            unsavedIds={unsavedIds}
            pathFor={schedulePath}
            selectionName={SELECTION_TRANSITION_NAME}
          />
        )}
        {sharedSchedules.length > 0 && (
          <>
            <h3 className="schedules-panel__group">Shared with you</h3>
            <ScheduleItems
              schedules={sharedSchedules}
              unsavedIds={unsavedIds}
              pathFor={schedulePath}
              selectionName={SELECTION_TRANSITION_NAME}
            />
          </>
        )}
      </nav>
    </>
  )
}

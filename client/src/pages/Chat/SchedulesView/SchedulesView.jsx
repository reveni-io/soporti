import ScreenTransition from '../../../common/ScreenTransition/ScreenTransition.jsx'
import { YOLO_SOURCE } from '../../../constants.js'
import { useSchedules } from '../hooks/useSchedules/useSchedules.js'
import ScheduleCreate from './ScheduleCreate/ScheduleCreate.jsx'
import ScheduleEditor from './ScheduleEditor/ScheduleEditor.jsx'
import SchedulesIntro from './SchedulesIntro/SchedulesIntro.jsx'
import SchedulesPanel from './SchedulesPanel/SchedulesPanel.jsx'
import SharedSchedule from './SharedSchedule/SharedSchedule.jsx'
import { NEW_DRAFT_KEY, applyExample, newDraft } from './schedule-draft.js'
import './SchedulesView.css'

const NEW_SCHEDULE_SOURCES = [YOLO_SOURCE]

export default function SchedulesView({
  token,
  onLogout,
  view,
  drafts,
  integrations,
  repos,
  defaultProfile,
  isSidebarCollapsed,
  onOpenSidebar,
  onExpandSidebar,
  onOpenConversation,
}) {
  const { schedules, loading, error, reload } = useSchedules(token, onLogout)
  const defaults = { sources: NEW_SCHEDULE_SOURCES, profile: defaultProfile }
  const selected = schedules.find(schedule => schedule.id === view.scheduleId) ?? null
  const isEditorOpen = view.isNewSchedule || view.scheduleId !== null

  function handlePickExample(example) {
    drafts.setDraft(NEW_DRAFT_KEY, applyExample(newDraft(defaults), example))
    view.showNewSchedule()
  }

  async function handleCreated(schedule) {
    await reload()
    view.showSchedule(schedule.id, { isJustCreated: true })
  }

  async function handleDeleted() {
    view.showSchedules()
    await reload()
  }

  function renderMain() {
    if (view.isNewSchedule) {
      return (
        <ScheduleCreate
          token={token}
          onLogout={onLogout}
          drafts={drafts}
          defaults={defaults}
          integrations={integrations}
          repos={repos}
          onCreated={handleCreated}
          onCancel={view.showSchedules}
        />
      )
    }
    if (view.scheduleId === null) {
      return (
        <SchedulesIntro
          schedules={schedules}
          loading={loading}
          error={error}
          onCreate={view.showNewSchedule}
          onPickExample={handlePickExample}
        />
      )
    }
    if (selected && !selected.isOwner) {
      return (
        <SharedSchedule
          key={selected.id}
          token={token}
          onLogout={onLogout}
          schedule={selected}
          integrations={integrations}
          onChanged={reload}
        />
      )
    }
    if (selected) {
      return (
        <ScheduleEditor
          key={selected.id}
          token={token}
          onLogout={onLogout}
          schedule={selected}
          drafts={drafts}
          integrations={integrations}
          repos={repos}
          isJustCreated={view.isJustCreated}
          onChanged={reload}
          onDeleted={handleDeleted}
          onOpenConversation={onOpenConversation}
        />
      )
    }
    if (loading) return <section className="schedule-page" />

    return <ScheduleMissing onBack={view.showSchedules} />
  }

  return (
    <>
      <ScreenTransition>
        <SchedulesPanel
          schedules={schedules}
          loading={loading}
          error={error}
          unsavedIds={Object.keys(drafts.drafts)}
          isEditorOpen={isEditorOpen}
          onCreate={view.showNewSchedule}
          isSidebarCollapsed={isSidebarCollapsed}
          onOpenSidebar={onOpenSidebar}
          onExpandSidebar={onExpandSidebar}
        />
      </ScreenTransition>
      <ScreenTransition>{renderMain()}</ScreenTransition>
    </>
  )
}

function ScheduleMissing({ onBack }) {
  return (
    <section className="schedule-page schedule-page--missing">
      <h2 className="schedule-page__missing-title">This scheduled query is gone</h2>
      <p className="schedule-page__missing-text">It was deleted, or it is no longer shared with you.</p>
      <button type="button" className="btn btn--secondary" onClick={onBack}>
        Back to the list
      </button>
    </section>
  )
}

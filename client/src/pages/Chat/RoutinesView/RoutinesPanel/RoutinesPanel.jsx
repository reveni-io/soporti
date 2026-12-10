import { Link, generatePath } from 'react-router-dom'
import BotAvatar from '../../../../common/BotAvatar/BotAvatar.jsx'
import Icon from '../../../../common/Icon/Icon.jsx'
import { MAX_ROUTINES_PER_BOT } from '../../../../constants.js'
import { ROUTES } from '../../../../router/constants.js'
import SidebarToggles from '../../SidebarToggles/SidebarToggles.jsx'
import ScheduleItems from '../../SchedulesView/ScheduleItems/ScheduleItems.jsx'
import './RoutinesPanel.css'

const AVATAR_SIZE = 32
const CRUMB_ICON_SIZE = 12
const SELECTION_TRANSITION_NAME = 'routines-panel-selection'

export default function RoutinesPanel({
  bot,
  routines,
  loading,
  error,
  unsavedIds,
  isEditorOpen,
  isSidebarCollapsed,
  onOpenSidebar,
  onExpandSidebar,
}) {
  const className = isEditorOpen ? 'routines-panel routines-panel--editor-open' : 'routines-panel'
  const botPath = generatePath(ROUTES.BOT, { botId: String(bot.id) })

  function routinePath(routine) {
    return generatePath(ROUTES.BOT_ROUTINE, { botId: String(bot.id), routineId: String(routine.id) })
  }

  return (
    <section className={className}>
      <header className="routines-panel__header">
        <SidebarToggles
          isSidebarCollapsed={isSidebarCollapsed}
          onOpenSidebar={onOpenSidebar}
          onExpandSidebar={onExpandSidebar}
        />
        <BotAvatar
          seed={bot.avatarSeed}
          avatarStyle={bot.avatarStyle}
          size={AVATAR_SIZE}
          isThinking={routines.some(routine => routine.running)}
        />
        <div className="routines-panel__heading">
          <Link className="routines-panel__crumb" to={botPath} aria-label={`Back to ${bot.name}`}>
            <Icon name="arrow-left" size={CRUMB_ICON_SIZE} />
            <span className="routines-panel__crumb-name">{bot.name}</span>
            {bot.unreadCount > 0 && (
              <span className="badge badge--success routines-panel__unread" aria-label={`${bot.unreadCount} new`}>
                {bot.unreadCount}
              </span>
            )}
          </Link>
          <h2 className="routines-panel__title">Routines</h2>
        </div>
      </header>

      <RoutineList
        botName={bot.name}
        routines={routines}
        loading={loading}
        error={error}
        unsavedIds={unsavedIds}
        pathFor={routinePath}
      />
    </section>
  )
}

function RoutineList({ botName, routines, loading, error, unsavedIds, pathFor }) {
  if (loading) return <p className="routines-panel__status">Loading…</p>
  if (error && routines.length === 0) {
    return (
      <p className="alert alert--error routines-panel__error" role="alert">
        {error}
      </p>
    )
  }
  if (routines.length === 0) {
    return (
      <p className="routines-panel__status">
        No routines yet. Ask {botName} in its chat to do something on a schedule.
      </p>
    )
  }

  return (
    <>
      <p className="routines-panel__count">
        {routines.length} of {MAX_ROUTINES_PER_BOT} · sorted by next run
      </p>
      <nav className="routines-panel__list" aria-label="Routines">
        <ScheduleItems
          schedules={routines}
          unsavedIds={unsavedIds}
          pathFor={pathFor}
          selectionName={SELECTION_TRANSITION_NAME}
        />
      </nav>
    </>
  )
}

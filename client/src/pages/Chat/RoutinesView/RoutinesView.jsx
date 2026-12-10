import { Link, generatePath } from 'react-router-dom'
import ScreenTransition from '../../../common/ScreenTransition/ScreenTransition.jsx'
import { ROUTES } from '../../../router/constants.js'
import { useBotRoutines } from '../hooks/useBotRoutines/useBotRoutines.js'
import BotNotFound from '../BotNotFound/BotNotFound.jsx'
import RoutineEditor from './RoutineEditor/RoutineEditor.jsx'
import RoutinesIntro from './RoutinesIntro/RoutinesIntro.jsx'
import RoutinesPanel from './RoutinesPanel/RoutinesPanel.jsx'

export default function RoutinesView({
  token,
  onLogout,
  view,
  bot,
  bots,
  isBotLoading,
  drafts,
  isSidebarCollapsed,
  onOpenSidebar,
  onExpandSidebar,
}) {
  const { routines, loading, error, reload } = useBotRoutines(token, view.botId, onLogout)
  const selected = routines.find(routine => routine.id === view.routineId) ?? null
  const isEditorOpen = view.routineId !== null

  async function handleDeleted() {
    view.showRoutines(view.botId, { replace: true })
    await reload()
  }

  if (!bot) {
    return (
      <ScreenTransition>
        <BotNotFound loading={isBotLoading} />
      </ScreenTransition>
    )
  }

  function renderMain() {
    if (view.routineId === null) return <RoutinesIntro bot={bot} routines={routines} loading={loading} error={error} />
    if (selected) {
      return (
        <RoutineEditor
          key={selected.id}
          token={token}
          onLogout={onLogout}
          bot={bot}
          bots={bots}
          routine={selected}
          drafts={drafts}
          onChanged={reload}
          onDeleted={handleDeleted}
        />
      )
    }
    if (loading) return <section className="schedule-page" />

    return <RoutineMissing bot={bot} onBack={() => view.showRoutines(bot.id)} />
  }

  return (
    <>
      <ScreenTransition>
        <RoutinesPanel
          bot={bot}
          routines={routines}
          loading={loading}
          error={error}
          unsavedIds={Object.keys(drafts.drafts)}
          isEditorOpen={isEditorOpen}
          isSidebarCollapsed={isSidebarCollapsed}
          onOpenSidebar={onOpenSidebar}
          onExpandSidebar={onExpandSidebar}
        />
      </ScreenTransition>
      <ScreenTransition>{renderMain()}</ScreenTransition>
    </>
  )
}

function RoutineMissing({ bot, onBack }) {
  return (
    <section className="schedule-page schedule-page--missing">
      <h2 className="schedule-page__missing-title">This routine is gone</h2>
      <p className="schedule-page__missing-text">
        It may have been deleted, or it was a one-time routine that already ran. Its reports stay in {bot.name}&apos;s
        chat.
      </p>
      <button type="button" className="btn btn--secondary" onClick={onBack}>
        Back to the routines
      </button>
      <Link className="btn btn--secondary" to={generatePath(ROUTES.BOT, { botId: String(bot.id) })}>
        Open the chat
      </Link>
    </section>
  )
}

import { Link, generatePath } from 'react-router-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import { ROUTES } from '../../../../router/constants.js'
import { STATUS_FAILING, scheduleStatus } from '../../SchedulesView/schedule-status.js'
import './RoutinesIntro.css'

const INTRO_ICON_SIZE = 40
const EXAMPLES = [
  'Every weekday at 9:00, summarize the new Sentry issues',
  'Every Monday at 8:30, list the merchants whose returns doubled last week',
  'Every hour, tell me if a Zendesk ticket has been waiting for more than a day',
]

function attentionNote(routines) {
  const failing = routines.filter(routine => scheduleStatus(routine) === STATUS_FAILING).length
  if (failing === 0) return null

  return failing === 1 ? '1 routine needs attention' : `${failing} routines need attention`
}

export default function RoutinesIntro({ bot, routines, loading, error }) {
  const botPath = generatePath(ROUTES.BOT, { botId: String(bot.id) })

  if (loading) return <section className="routines-intro" />
  if (routines.length === 0 && error) return <section className="routines-intro" />
  if (routines.length === 0) return <RoutinesExplainer bot={bot} botPath={botPath} />

  const note = attentionNote(routines)

  return (
    <section className="routines-intro">
      <Icon name="clock" size={INTRO_ICON_SIZE} className="routines-intro__icon" />
      <h2 className="routines-intro__title">Pick a routine</h2>
      <p className="routines-intro__text">
        {bot.name} runs these on its own and posts each report in its chat. New routines are created by asking{' '}
        {bot.name} in the chat.
      </p>
      {note && <p className="routines-intro__attention">{note}</p>}
      <Link className="btn btn--secondary" to={botPath}>
        Open {bot.name}&apos;s chat
      </Link>
    </section>
  )
}

function RoutinesExplainer({ bot, botPath }) {
  return (
    <section className="routines-intro routines-intro--empty">
      <Icon name="clock" size={INTRO_ICON_SIZE} className="routines-intro__icon" />
      <h2 className="routines-intro__title">No routines yet</h2>
      <p className="routines-intro__text">
        Ask {bot.name} in its chat to do something on a schedule, and the routine shows up here to edit, pause or run on
        demand.
      </p>
      <p className="routines-intro__examples-label">For example</p>
      <ul className="routines-intro__examples">
        {EXAMPLES.map(example => (
          <li key={example} className="routines-intro__example">
            “{example}”
          </li>
        ))}
      </ul>
      <Link className="btn btn--primary" to={botPath}>
        Ask {bot.name} in its chat
      </Link>
    </section>
  )
}

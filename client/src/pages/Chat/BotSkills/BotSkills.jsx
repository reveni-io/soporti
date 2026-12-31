import { generatePath } from 'react-router-dom'
import DeleteControl from '../../../common/DeleteControl/DeleteControl.jsx'
import { ROUTES } from '../../../router/constants.js'
import BotPage from '../BotPage/BotPage.jsx'
import { useBotSkills } from '../hooks/useBotSkills/useBotSkills.js'
import { formatRunTime } from '../describe-schedule.js'
import './BotSkills.css'

export default function BotSkills({ bot, token, onLogout }) {
  const { skills, loading, error, isBusy, actionError, remove } = useBotSkills(token, bot.id, onLogout)

  return (
    <BotPage title="Skills" backTo={generatePath(ROUTES.BOT, { botId: String(bot.id) })} backLabel={bot.name}>
      <p className="bot-skills__text">
        A skill is how {bot.name} does a task the way you want it: the steps, the sources and the format of the answer.
        It saves one on its own and loads it whenever a request fits, in its chat and in its routines. Delete one that
        no longer applies, or ask it in the chat to change one.
      </p>

      {actionError && (
        <p className="alert alert--error" role="alert">
          {actionError}
        </p>
      )}

      <SkillList botName={bot.name} skills={skills} loading={loading} error={error} isBusy={isBusy} onDelete={remove} />
    </BotPage>
  )
}

function SkillList({ botName, skills, loading, error, isBusy, onDelete }) {
  if (loading) return <p className="bot-skills__text">Loading…</p>
  if (error) {
    return (
      <p className="alert alert--error" role="alert">
        {error}
      </p>
    )
  }
  if (skills.length === 0) {
    return (
      <p className="bot-skills__text">
        No skills yet. {botName} saves one when you ask it to always do something a certain way, when you correct how it
        did a task, or when you ask it for the same kind of task a second time.
      </p>
    )
  }

  return (
    <ul className="bot-skills__list">
      {skills.map(skill => (
        <li key={skill.id} className="card bot-skills__item">
          <div className="bot-skills__info">
            <span className="bot-skills__name">{skill.name}</span>
            <p className="bot-skills__when">{skill.whenToUse}</p>
            <span className="bot-skills__changed">Changed {formatRunTime(skill.updatedAt)}</span>
          </div>
          <DeleteControl
            label="Delete"
            question={`Delete the skill ${skill.name}?`}
            busy={isBusy}
            onDelete={() => onDelete(skill.name)}
          />
        </li>
      ))}
    </ul>
  )
}

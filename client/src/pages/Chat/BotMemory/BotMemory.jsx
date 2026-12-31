import { generatePath } from 'react-router-dom'
import DeleteControl from '../../../common/DeleteControl/DeleteControl.jsx'
import { ROUTES } from '../../../router/constants.js'
import BotPage from '../BotPage/BotPage.jsx'
import { useBotMemories } from '../hooks/useBotMemories/useBotMemories.js'
import { formatRunTime } from '../describe-schedule.js'
import './BotMemory.css'

export default function BotMemory({ bot, token, onLogout }) {
  const { memories, loading, error, isBusy, actionError, forget, forgetAll } = useBotMemories(token, bot.id, onLogout)

  return (
    <BotPage title="Memory" backTo={generatePath(ROUTES.BOT, { botId: String(bot.id) })} backLabel={bot.name}>
      <p className="bot-memory__text">
        {bot.name} keeps these notes between its runs and its chat and reads them before it acts: what you asked it to
        keep in mind, exceptions that keep applying and warnings that are still open. Forget one it should not keep, or
        ask it in the chat to remember or forget something.
      </p>

      {actionError && (
        <p className="alert alert--error" role="alert">
          {actionError}
        </p>
      )}

      <MemoryList
        botName={bot.name}
        memories={memories}
        loading={loading}
        error={error}
        isBusy={isBusy}
        onForget={forget}
        onForgetAll={forgetAll}
      />
    </BotPage>
  )
}

function MemoryList({ botName, memories, loading, error, isBusy, onForget, onForgetAll }) {
  if (loading) return <p className="bot-memory__text">Loading…</p>
  if (error) {
    return (
      <p className="alert alert--error" role="alert">
        {error}
      </p>
    )
  }
  if (memories.length === 0) {
    return (
      <p className="bot-memory__text">
        Nothing saved yet. {botName} saves a memory when you ask it to remember something, or when an exception or an
        open warning matters to its later runs.
      </p>
    )
  }

  return (
    <>
      <ul className="bot-memory__list">
        {memories.map(memory => (
          <li key={memory.id} className="card bot-memory__item">
            <div className="bot-memory__info">
              <p className="bot-memory__content">{memory.content}</p>
              <span className="bot-memory__saved">Saved {formatRunTime(memory.createdAt)}</span>
            </div>
            <DeleteControl
              label="Forget"
              question="Forget this memory?"
              busy={isBusy}
              onDelete={() => onForget(memory.id)}
            />
          </li>
        ))}
      </ul>
      <div className="bot-memory__footer">
        <DeleteControl
          label="Forget everything"
          question={`Forget everything ${botName} remembers?`}
          busy={isBusy}
          onDelete={onForgetAll}
        />
      </div>
    </>
  )
}

import DeleteControl from '../../../common/DeleteControl/DeleteControl.jsx'
import ModalFrame from '../../../common/ModalFrame/ModalFrame.jsx'
import { useBotMemories } from '../hooks/useBotMemories/useBotMemories.js'
import { formatRunTime } from '../describe-schedule.js'
import './MemoryModal.css'

export default function MemoryModal({ bot, token, onClose, onLogout }) {
  const { memories, loading, error, isBusy, actionError, forget, forgetAll } = useBotMemories(token, bot.id, onLogout)

  return (
    <ModalFrame title="Memory" className="memory-modal" onClose={onClose}>
      <p className="memory-modal__text">
        {bot.name} keeps these notes between its runs and its chat and reads them before it acts: what it already
        reported or did, and what you asked it to keep in mind. Forget one it should not keep, or ask it in the chat to
        remember or forget something.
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
    </ModalFrame>
  )
}

function MemoryList({ botName, memories, loading, error, isBusy, onForget, onForgetAll }) {
  if (loading) return <p className="memory-modal__text">Loading…</p>
  if (error) {
    return (
      <p className="alert alert--error" role="alert">
        {error}
      </p>
    )
  }
  if (memories.length === 0) {
    return (
      <p className="memory-modal__text">
        Nothing saved yet. {botName} saves a memory when it reports or does something a later run should not repeat, or
        when you ask it to remember something.
      </p>
    )
  }

  return (
    <>
      <ul className="memory-modal__list">
        {memories.map(memory => (
          <li key={memory.id} className="card memory-modal__item">
            <div className="memory-modal__info">
              <p className="memory-modal__content">{memory.content}</p>
              <span className="memory-modal__saved">Saved {formatRunTime(memory.createdAt)}</span>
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
      <DeleteControl
        label="Forget everything"
        question={`Forget everything ${botName} remembers?`}
        busy={isBusy}
        onDelete={onForgetAll}
      />
    </>
  )
}

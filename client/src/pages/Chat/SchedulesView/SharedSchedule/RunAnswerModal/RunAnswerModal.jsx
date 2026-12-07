import Message from '../../../../../common/Message/Message.jsx'
import ModalFrame from '../../../../../common/ModalFrame/ModalFrame.jsx'
import { useScheduleRun } from '../../../hooks/useScheduleRun/useScheduleRun.js'
import { formatMoment } from '../../run-times.js'
import './RunAnswerModal.css'

export default function RunAnswerModal({ token, scheduleId, run, timezone, onLogout, onClose }) {
  const answer = useScheduleRun(token, scheduleId, run.id, onLogout)

  return (
    <ModalFrame
      title={`Answer · ${formatMoment(run.createdAt, { timezone })}`}
      className="run-answer-modal"
      onClose={onClose}
    >
      <RunAnswer answer={answer} />
      <div className="modal__actions">
        <button type="button" className="btn btn--secondary" onClick={onClose}>
          Done
        </button>
      </div>
    </ModalFrame>
  )
}

function RunAnswer({ answer }) {
  if (answer.loading) return <p className="run-answer-modal__status">Loading the answer…</p>
  if (answer.error) return <p className="alert alert--error">{answer.error}</p>

  return (
    <div className="run-answer-modal__messages">
      {answer.messages.map((message, index) => (
        <Message key={index} message={message} isStreaming={false} token={null} />
      ))}
    </div>
  )
}

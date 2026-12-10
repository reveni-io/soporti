import { useId } from 'react'
import {
  ROUTINE_FREQUENCY_OPTIONS,
  ROUTINE_INSTRUCTION_MAX_LENGTH,
  ROUTINE_TITLE_MAX_LENGTH,
} from '../../../../constants.js'
import { useRoutineDraft } from '../../hooks/useRoutineDraft/useRoutineDraft.js'
import CadencePicker from '../../SchedulesView/CadencePicker/CadencePicker.jsx'
import { toRoutineInput } from '../routine-draft.js'
import './RoutineForm.css'

const INSTRUCTION_ROWS = 6

export default function RoutineForm({ routine, isSaving, onSave, onCancel }) {
  const { draft, problem, update } = useRoutineDraft(routine)
  const titleId = useId()
  const instructionId = useId()
  const instructionHintId = useId()

  function handleSubmit(event) {
    event.preventDefault()
    if (problem) return

    onSave(toRoutineInput(draft))
  }

  return (
    <form className="routine-form" onSubmit={handleSubmit}>
      <div className="routine-form__field">
        <label className="routine-form__label" htmlFor={titleId}>
          Title
        </label>
        <input
          id={titleId}
          className="input"
          value={draft.title}
          maxLength={ROUTINE_TITLE_MAX_LENGTH}
          onChange={event => update({ title: event.target.value })}
        />
      </div>

      <div className="routine-form__field">
        <label className="routine-form__label" htmlFor={instructionId}>
          Instruction
        </label>
        <textarea
          id={instructionId}
          className="textarea"
          rows={INSTRUCTION_ROWS}
          value={draft.instruction}
          maxLength={ROUTINE_INSTRUCTION_MAX_LENGTH}
          aria-describedby={instructionHintId}
          onChange={event => update({ instruction: event.target.value })}
        />
        <p id={instructionHintId} className="routine-form__hint">
          Each run reads only this instruction and its last report, never the chat: say what to check, where, and how to
          report it.
        </p>
      </div>

      <fieldset className="routine-form__when">
        <legend className="routine-form__label">When</legend>
        <CadencePicker draft={draft} frequencies={ROUTINE_FREQUENCY_OPTIONS} onChange={update} />
      </fieldset>

      {problem && <p className="routine-form__problem">{problem}</p>}

      <div className="modal__actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={Boolean(problem) || isSaving}>
          {isSaving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}

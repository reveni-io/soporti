import { useRef } from 'react'
import { Link, generatePath } from 'react-router-dom'
import DeleteControl from '../../../../common/DeleteControl/DeleteControl.jsx'
import Icon from '../../../../common/Icon/Icon.jsx'
import {
  ROUTINE_FREQUENCY_OPTIONS,
  ROUTINE_INSTRUCTION_MAX_LENGTH,
  ROUTINE_TITLE_MAX_LENGTH,
  SCHEDULE_STATUS_ERROR,
} from '../../../../constants.js'
import { ROUTES } from '../../../../router/constants.js'
import BotMentionMenu from '../../BotMentionMenu/BotMentionMenu.jsx'
import { useBotMentions } from '../../hooks/useBotMentions/useBotMentions.js'
import { useBotSkillCommands } from '../../hooks/useBotSkillCommands/useBotSkillCommands.js'
import { useRoutineEditor } from '../../hooks/useRoutineEditor/useRoutineEditor.js'
import { useSkillCompletion } from '../../hooks/useSkillCompletion/useSkillCompletion.js'
import { ACTION_DELETE } from '../../hooks/useScheduleActions/useScheduleActions.js'
import CadencePicker from '../../SchedulesView/CadencePicker/CadencePicker.jsx'
import EditorSaveBar from '../../SchedulesView/EditorSaveBar/EditorSaveBar.jsx'
import EditorTitle from '../../SchedulesView/EditorTitle/EditorTitle.jsx'
import InputField from '../../SchedulesView/InputField/InputField.jsx'
import EditorTopbar from '../../SchedulesView/ScheduleEditor/EditorTopbar/EditorTopbar.jsx'
import QuestionField from '../../SchedulesView/QuestionField/QuestionField.jsx'
import { formatMoment } from '../../SchedulesView/run-times.js'
import { describeInputTask } from '../../SchedulesView/schedule-input.js'
import SkillMenu from '../../SkillMenu/SkillMenu.jsx'
import './RoutineEditor.css'

const CARD_ICON_SIZE = 16
const NOTICE_ICON_SIZE = 18
const INSTRUCTION_PLACEHOLDER = 'Say what to check, where, and how to report it'
const INSTRUCTION_HINT =
  'Each run reads only this instruction and its last report, never the chat: say what to check, where, and how to report it.'

function routineMoment(routine, instant) {
  return formatMoment(instant, { timezone: routine.timezone })
}

export default function RoutineEditor({ token, onLogout, bot, bots = [], routine, drafts, onChanged, onDeleted }) {
  const editor = useRoutineEditor({ token, botId: bot.id, routine, drafts, onLogout, onChanged, onDeleted })
  const { draft, update } = editor
  const instructionRef = useRef(null)
  const instructionField = {
    value: draft.instruction,
    onChange: instruction => update({ instruction }),
    textareaRef: instructionRef,
  }
  const mentions = useBotMentions({ bots, ownBotId: bot.id, ...instructionField })
  const botSkills = useBotSkillCommands(token, { botId: bot.id, onLogout })
  const skillCommands = useSkillCompletion({ skills: botSkills.skills, ...instructionField })
  const isSkillMenuOpen = skillCommands.isOpen && !mentions.isOpen
  const botPath = generatePath(ROUTES.BOT, { botId: String(bot.id) })
  const routinesPath = generatePath(ROUTES.BOT_ROUTINES, { botId: String(bot.id) })
  const hasFailed = routine.lastStatus === SCHEDULE_STATUS_ERROR && !routine.running
  const inputTask = describeInputTask(draft.input, bot.name)

  function handleInstructionChange(instruction) {
    update({ instruction })
    mentions.track(instruction)
    skillCommands.track(instruction)
  }

  function handleInstructionKeyDown(event) {
    const menu = mentions.isOpen ? mentions : skillCommands
    menu.onKeyDown(event)
  }

  function handleInstructionSelect(event) {
    mentions.onSelectionChange(event)
    skillCommands.onSelectionChange(event)
  }

  function handleInstructionBlur() {
    mentions.dismiss()
    skillCommands.dismiss()
  }

  return (
    <section className="schedule-page routine-editor" aria-label={routine.title}>
      <EditorTopbar schedule={routine} editor={editor} backTo={routinesPath} backLabel="Back to the routines">
        <DeleteControl
          label="Delete"
          question="Delete this routine?"
          busy={editor.pending === ACTION_DELETE}
          onDelete={editor.remove}
        />
      </EditorTopbar>

      <div className="schedule-page__scroll">
        <div className="schedule-page__body">
          {hasFailed && <FailureNotice routine={routine} editor={editor} />}
          {editor.error && (
            <p className="alert alert--error" role="alert">
              {editor.error}
            </p>
          )}
          {routine.running && (
            <p className="routine-editor__running" role="status">
              Running now. {bot.name} posts the report in its chat when it finishes, so you can leave this page.
            </p>
          )}

          <div className="routine-editor__identity">
            <EditorTitle
              label="Title"
              placeholder="Name this routine"
              maxLength={ROUTINE_TITLE_MAX_LENGTH}
              value={draft.title}
              onChange={title => update({ title })}
            />
            <p className="routine-editor__meta">
              <span>{routine.lastRunAt ? `Last run ${routineMoment(routine, routine.lastRunAt)}` : 'Not run yet'}</span>
              <span aria-hidden="true">·</span>
              <Link className="routine-editor__link" to={botPath}>
                Open the chat
              </Link>
            </p>
          </div>

          <section className="schedule-card" aria-labelledby="routine-editor-input">
            <h3 id="routine-editor-input" className="schedule-card__title">
              <Icon name="download" size={CARD_ICON_SIZE} />
              Input
            </h3>
            <InputField
              token={token}
              onLogout={onLogout}
              input={draft.input}
              frequency={draft.frequency}
              onChange={input => update({ input })}
            />
          </section>

          <section className="schedule-card" aria-labelledby="routine-editor-instruction">
            <h3 id="routine-editor-instruction" className="schedule-card__title">
              <Icon name="edit" size={CARD_ICON_SIZE} />
              {inputTask?.title ?? `What ${bot.name} does when it runs`}
            </h3>
            <QuestionField
              label="Instruction"
              maxLength={ROUTINE_INSTRUCTION_MAX_LENGTH}
              placeholder={INSTRUCTION_PLACEHOLDER}
              value={draft.instruction}
              onChange={handleInstructionChange}
              textareaRef={instructionRef}
              onKeyDown={handleInstructionKeyDown}
              onSelect={handleInstructionSelect}
              onBlur={handleInstructionBlur}
            >
              {mentions.isOpen && (
                <BotMentionMenu
                  bots={mentions.candidates}
                  activeIndex={mentions.activeIndex}
                  onSelect={mentions.select}
                />
              )}
              {isSkillMenuOpen && (
                <SkillMenu
                  groups={skillCommands.groups}
                  activeIndex={skillCommands.activeIndex}
                  onSelect={skillCommands.select}
                />
              )}
            </QuestionField>
          </section>
          <p className="routine-editor__hint">{inputTask?.hint ?? INSTRUCTION_HINT}</p>

          <section className="schedule-card" aria-labelledby="routine-editor-when">
            <h3 id="routine-editor-when" className="schedule-card__title">
              <Icon name="clock" size={CARD_ICON_SIZE} />
              When
            </h3>
            <CadencePicker draft={draft} frequencies={ROUTINE_FREQUENCY_OPTIONS} onChange={update} />
          </section>
        </div>
      </div>

      <EditorSaveBar editor={editor} schedule={routine} />
    </section>
  )
}

function FailureNotice({ routine, editor }) {
  const retry = routine.paused
    ? 'It is paused, so it will not try again.'
    : `It will try again ${routineMoment(routine, routine.nextRunAt)}.`

  return (
    <div className="alert alert--warning routine-editor__failure" role="alert">
      <Icon name="alert" size={NOTICE_ICON_SIZE} className="routine-editor__failure-icon" />
      <div className="routine-editor__failure-text">
        <p>
          <strong>Needs attention.</strong> The last run failed {routineMoment(routine, routine.lastRunAt)}. {retry}
        </p>
        {routine.lastError && <p className="routine-editor__failure-detail">{routine.lastError}</p>}
      </div>
      <button
        type="button"
        className="btn btn--secondary btn--sm"
        disabled={editor.pending !== null}
        onClick={editor.runNow}
      >
        Run again
      </button>
    </div>
  )
}

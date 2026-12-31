import { generatePath } from 'react-router-dom'
import { BOT_SKILL_WHEN_TO_USE_MAX_LENGTH, MAX_INSTRUCTIONS_LENGTH, SKILL_NAME_MAX_LENGTH } from '../../../constants.js'
import { ROUTES } from '../../../router/constants.js'
import BotPage from '../BotPage/BotPage.jsx'
import { useBotSkillEditor } from '../hooks/useBotSkillEditor/useBotSkillEditor.js'
import './BotSkillEditor.css'

const WHEN_TO_USE_ROWS = 3
const INSTRUCTIONS_ROWS = 16

export default function BotSkillEditor({ bot, skillName, token, onLogout, onClose }) {
  const editor = useBotSkillEditor(token, { botId: bot.id, skillName, onLogout, onSaved: onClose })
  const listPath = generatePath(ROUTES.BOT_SKILLS, { botId: String(bot.id) })

  return (
    <BotPage title={skillName} backTo={listPath} backLabel="Skills">
      <SkillFields editor={editor} botName={bot.name} onCancel={onClose} />
    </BotPage>
  )
}

function SkillFields({ editor, botName, onCancel }) {
  if (editor.loading) return <p className="bot-skill-editor__hint">Loading…</p>
  if (editor.loadError) {
    return (
      <p className="alert alert--error" role="alert">
        {editor.loadError}
      </p>
    )
  }

  function handleNameChange(event) {
    editor.update('name', event.target.value.toLowerCase())
  }

  function handleTextChange(event) {
    editor.update(event.target.name, event.target.value)
  }

  function handleSubmit(event) {
    event.preventDefault()

    if (editor.canSave) editor.save()
  }

  return (
    <form className="bot-skill-editor" onSubmit={handleSubmit}>
      <label className="bot-skill-editor__field">
        Name
        <input
          className="input bot-skill-editor__name"
          value={editor.draft.name}
          onChange={handleNameChange}
          maxLength={SKILL_NAME_MAX_LENGTH}
          disabled={editor.isSaving}
        />
      </label>
      {editor.isNameInvalid && (
        <span className="bot-skill-editor__hint bot-skill-editor__hint--error">
          Use lowercase letters, numbers and hyphens only (1-{SKILL_NAME_MAX_LENGTH} characters).
        </span>
      )}

      <label className="bot-skill-editor__field">
        When to use it
        <textarea
          className="textarea"
          name="whenToUse"
          value={editor.draft.whenToUse}
          onChange={handleTextChange}
          maxLength={BOT_SKILL_WHEN_TO_USE_MAX_LENGTH}
          rows={WHEN_TO_USE_ROWS}
          disabled={editor.isSaving}
        />
      </label>
      <span className="bot-skill-editor__hint bot-skill-editor__count">
        {editor.draft.whenToUse.length}/{BOT_SKILL_WHEN_TO_USE_MAX_LENGTH}
      </span>

      <label className="bot-skill-editor__field">
        Instructions
        <textarea
          className="textarea bot-skill-editor__instructions"
          name="instructions"
          value={editor.draft.instructions}
          onChange={handleTextChange}
          maxLength={MAX_INSTRUCTIONS_LENGTH}
          rows={INSTRUCTIONS_ROWS}
          disabled={editor.isSaving}
        />
      </label>
      <span className="bot-skill-editor__hint">
        A change applies the next time {botName} uses this skill, in its chat and in its routines.
      </span>

      {editor.saveError && (
        <p className="alert alert--error" role="alert">
          {editor.saveError}
        </p>
      )}

      <div className="bot-skill-editor__actions">
        <button type="button" className="btn btn--secondary" onClick={onCancel} disabled={editor.isSaving}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={!editor.canSave}>
          {editor.isSaving ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  )
}

import { useEffect, useRef, useState } from 'react'
import { SKILL_NAME_RE } from '../../../../constants.js'
import { getBotSkill, isUnauthorized, updateBotSkill } from '../../../../services/services.js'

const NOT_FOUND_STATUS = 404
const GONE_WHILE_EDITING =
  'This skill is no longer there: the bot deleted or renamed it while you were editing. What you wrote is still here.'

function toDraft(skill) {
  return { name: skill.name, whenToUse: skill.whenToUse, instructions: skill.instructions }
}

function isComplete(draft) {
  return SKILL_NAME_RE.test(draft.name) && draft.whenToUse.trim() !== '' && draft.instructions.trim() !== ''
}

function isChanged(draft, saved) {
  return Object.keys(draft).some(key => draft[key] !== saved[key])
}

function describeSaveError(err) {
  if (err.status === NOT_FOUND_STATUS) return GONE_WHILE_EDITING

  return err.message
}

export function useBotSkillEditor(token, { botId, skillName, onLogout, onSaved }) {
  const [saved, setSaved] = useState(null)
  const [draft, setDraft] = useState(null)
  const [loadError, setLoadError] = useState(null)
  const [saveError, setSaveError] = useState(null)
  const [isSaving, setIsSaving] = useState(false)
  const onLogoutRef = useRef(onLogout)
  onLogoutRef.current = onLogout

  useEffect(() => {
    let active = true

    async function load() {
      try {
        const { skill } = await getBotSkill(token, botId, skillName)

        if (!active) return

        setSaved(toDraft(skill))
        setDraft(toDraft(skill))
      } catch (err) {
        if (!active) return
        if (isUnauthorized(err)) {
          onLogoutRef.current?.()
          return
        }
        setLoadError(err.message)
      }
    }

    load()

    return () => {
      active = false
    }
  }, [token, botId, skillName])

  function update(field, value) {
    setSaveError(null)
    setDraft(current => ({ ...current, [field]: value }))
  }

  async function save() {
    setIsSaving(true)
    setSaveError(null)
    try {
      await updateBotSkill(token, botId, skillName, draft)
      await onSaved()
    } catch (err) {
      if (isUnauthorized(err)) {
        onLogout?.()
        return
      }
      setSaveError(describeSaveError(err))
    } finally {
      setIsSaving(false)
    }
  }

  return {
    draft,
    isNameInvalid: draft !== null && draft.name !== '' && !SKILL_NAME_RE.test(draft.name),
    loading: draft === null && loadError === null,
    loadError,
    saveError,
    isSaving,
    canSave: draft !== null && isComplete(draft) && isChanged(draft, saved) && !isSaving,
    update,
    save,
  }
}

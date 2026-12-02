import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { createSchedule } from '../../../../services/services.js'
import {
  NEW_DRAFT_KEY,
  applyExample,
  draftProblem,
  newDraft,
  toScheduleInput,
} from '../../SchedulesView/schedule-draft.js'
import { useScheduleDraft } from '../useScheduleDraft/useScheduleDraft.js'

export function useScheduleCreate({ token, defaults, drafts, onLogout, onCreated }) {
  const { draft, update, discard } = useScheduleDraft(drafts, NEW_DRAFT_KEY, newDraft(defaults))
  const action = useSaveField(onLogout)
  const problem = draftProblem(draft)

  async function create() {
    if (problem) return

    let created = null
    const isDone = await action.save(async () => {
      const data = await createSchedule(token, toScheduleInput(draft))
      created = data.schedule
    })
    if (!isDone) return

    discard()
    await onCreated(created)
  }

  function pickExample(example) {
    update(applyExample(draft, example))
  }

  return { draft, problem, update, pickExample, create, isCreating: action.saving, error: action.error }
}

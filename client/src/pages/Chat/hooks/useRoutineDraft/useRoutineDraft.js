import { useState } from 'react'
import { draftFromRoutine, routineDraftProblem } from '../../RoutinesModal/routine-draft.js'

export function useRoutineDraft(routine) {
  const [draft, setDraft] = useState(() => draftFromRoutine(routine))

  function update(patch) {
    setDraft(current => ({ ...current, ...patch }))
  }

  return { draft, problem: routineDraftProblem(draft), update }
}

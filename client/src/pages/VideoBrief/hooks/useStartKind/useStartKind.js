import { useState } from 'react'
import { VIDEO_START_KINDS } from '../../../../constants.js'

export function useStartKind({ sourceKind, isStoryAvailable }) {
  const [pickedKind, setPickedKind] = useState(VIDEO_START_KINDS.SENTENCE)
  const [cardKind, setCardKind] = useState(null)

  if (sourceKind !== cardKind) {
    setCardKind(sourceKind)

    if (sourceKind) setPickedKind(sourceKind)
  }

  const isStoryGone = pickedKind === VIDEO_START_KINDS.STORY && !isStoryAvailable && !sourceKind

  return { startKind: isStoryGone ? VIDEO_START_KINDS.SENTENCE : pickedKind, selectStartKind: setPickedKind }
}

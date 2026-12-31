import { useState } from 'react'
import { VIDEO_STAGES, VIDEO_STEPS } from '../../../../constants.js'

export function useStudioStep(video) {
  const [chosen, setChosen] = useState(null)

  const isProduction = video?.stage === VIDEO_STAGES.PRODUCTION
  const step = isProduction ? (chosen ?? VIDEO_STEPS.VIDEO) : VIDEO_STEPS.STORYBOARD

  function resetStep() {
    setChosen(null)
  }

  return { step, selectStep: setChosen, resetStep }
}

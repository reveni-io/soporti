import { useEffect, useRef } from 'react'
import { useBotSkills } from '../useBotSkills/useBotSkills.js'

export function useBotSkillCommands(token, { botId, isAnswering = false, onLogout }) {
  const { skills, reload } = useBotSkills(botId ? token : null, botId, onLogout)
  const wasAnswering = useRef(isAnswering)

  useEffect(() => {
    const hasFinished = wasAnswering.current && !isAnswering
    wasAnswering.current = isAnswering

    if (hasFinished) reload()
  }, [isAnswering, reload])

  return { skills }
}

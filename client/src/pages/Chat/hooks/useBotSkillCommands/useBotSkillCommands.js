import { useCallback, useEffect, useRef, useState } from 'react'
import { usePolledResource } from '../../../../hooks/usePolledResource/usePolledResource.js'
import { getBotSkills } from '../../../../services/services.js'

const NO_SKILLS = []
const NO_POLL_INTERVAL_MS = 0

function neverPoll() {
  return false
}

export function useBotSkillCommands(token, { botId, isAnswering, onLogout }) {
  const [answersSeen, setAnswersSeen] = useState(0)
  const fetchForBot = useCallback(
    async currentToken => ({ botId, answersSeen, ...(await getBotSkills(currentToken, botId)) }),
    [botId, answersSeen]
  )
  const { data } = usePolledResource(fetchForBot, {
    token: botId ? token : null,
    intervalMs: NO_POLL_INTERVAL_MS,
    shouldPoll: neverPoll,
    onLogout,
  })
  const wasAnswering = useRef(isAnswering)

  useEffect(() => {
    const hasFinished = wasAnswering.current && !isAnswering
    wasAnswering.current = isAnswering
    if (hasFinished) setAnswersSeen(count => count + 1)
  }, [isAnswering])

  return { skills: botId && data?.botId === botId ? data.skills : NO_SKILLS }
}

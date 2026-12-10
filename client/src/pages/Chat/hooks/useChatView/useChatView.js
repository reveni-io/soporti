import { generatePath, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { ROUTES } from '../../../../router/constants.js'

const ID_RE = /^\d{1,9}$/

function parseId(match, param) {
  if (!match || !ID_RE.test(match.params[param])) return null

  return Number(match.params[param])
}

export function useChatView() {
  const navigate = useNavigate()
  const location = useLocation()
  const botMatch = useMatch(ROUTES.BOT)
  const memoryMatch = useMatch(ROUTES.BOT_MEMORY)
  const botsMatch = useMatch(ROUTES.BOTS)
  const schedulesMatch = useMatch(ROUTES.SCHEDULES)
  const newScheduleMatch = useMatch(ROUTES.SCHEDULE_NEW)
  const scheduleMatch = useMatch(ROUTES.SCHEDULE)

  const isBotView = Boolean(botMatch)
  const isMemoryView = Boolean(memoryMatch)
  const isBotsView = Boolean(botsMatch)
  const isNewSchedule = Boolean(newScheduleMatch)
  const isSchedulesView = Boolean(schedulesMatch || scheduleMatch)
  const isChatView = !isBotView && !isMemoryView && !isBotsView && !isSchedulesView

  function showChat() {
    if (!isChatView) navigate(ROUTES.CHAT)
  }

  function showBots() {
    navigate(ROUTES.BOTS)
  }

  function showBot(id) {
    navigate(generatePath(ROUTES.BOT, { botId: String(id) }))
  }

  function showBotMemory(id) {
    navigate(generatePath(ROUTES.BOT_MEMORY, { botId: String(id) }))
  }

  function showSchedules() {
    navigate(ROUTES.SCHEDULES)
  }

  function showSchedule(id, { isJustCreated = false } = {}) {
    navigate(generatePath(ROUTES.SCHEDULE, { scheduleId: String(id) }), {
      state: isJustCreated ? { isJustCreated } : null,
    })
  }

  function showNewSchedule() {
    navigate(ROUTES.SCHEDULE_NEW)
  }

  return {
    isChatView,
    isBotsView,
    isBotView,
    isMemoryView,
    isSchedulesView,
    isNewSchedule,
    botId: parseId(botMatch ?? memoryMatch, 'botId'),
    openBotId: parseId(botMatch, 'botId'),
    scheduleId: isNewSchedule ? null : parseId(scheduleMatch, 'scheduleId'),
    isJustCreated: Boolean(location.state?.isJustCreated),
    showChat,
    showBots,
    showBot,
    showBotMemory,
    showSchedules,
    showSchedule,
    showNewSchedule,
  }
}

import { generatePath, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { SKILL_NAME_RE } from '../../../../constants.js'
import { BOT_SKILLS_ORIGIN, ROUTES } from '../../../../router/constants.js'

const ID_RE = /^\d{1,9}$/

function parseId(match, param) {
  if (!match || !ID_RE.test(match.params[param])) return null

  return Number(match.params[param])
}

function parseSkillName(match) {
  if (!match || !SKILL_NAME_RE.test(match.params.skillName)) return null

  return match.params.skillName
}

export function useChatView() {
  const navigate = useNavigate()
  const location = useLocation()
  const botMatch = useMatch(ROUTES.BOT)
  const memoryMatch = useMatch(ROUTES.BOT_MEMORY)
  const skillsMatch = useMatch(ROUTES.BOT_SKILLS)
  const skillMatch = useMatch(ROUTES.BOT_SKILL)
  const routinesMatch = useMatch(ROUTES.BOT_ROUTINES)
  const routineMatch = useMatch(ROUTES.BOT_ROUTINE)
  const botsMatch = useMatch(ROUTES.BOTS)
  const schedulesMatch = useMatch(ROUTES.SCHEDULES)
  const newScheduleMatch = useMatch(ROUTES.SCHEDULE_NEW)
  const scheduleMatch = useMatch(ROUTES.SCHEDULE)

  const isBotView = Boolean(botMatch)
  const isMemoryView = Boolean(memoryMatch)
  const isSkillsView = Boolean(skillsMatch || skillMatch)
  const isBotsView = Boolean(botsMatch)
  const isNewSchedule = Boolean(newScheduleMatch)
  const isSchedulesView = Boolean(schedulesMatch || scheduleMatch)
  const isRoutinesView = Boolean(routinesMatch || routineMatch)
  const isBotPageView = isBotView || isMemoryView || isSkillsView
  const isChatView = !isBotPageView && !isBotsView && !isSchedulesView && !isRoutinesView
  const botId = parseId(botMatch ?? memoryMatch ?? skillsMatch ?? skillMatch ?? routineMatch ?? routinesMatch, 'botId')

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

  function showBotSkills(id, options) {
    navigate(generatePath(ROUTES.BOT_SKILLS, { botId: String(id) }), options)
  }

  function closeBotSkill(id) {
    if (location.state?.from === BOT_SKILLS_ORIGIN) {
      navigate(-1)
      return
    }

    showBotSkills(id, { replace: true })
  }

  function showRoutines(id, options) {
    navigate(generatePath(ROUTES.BOT_ROUTINES, { botId: String(id) }), options)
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
    isSkillsView,
    isBotPageView,
    isSchedulesView,
    isRoutinesView,
    isNewSchedule,
    botId,
    chatBotId: isBotPageView ? botId : null,
    openBotId: parseId(botMatch, 'botId'),
    routineId: parseId(routineMatch, 'routineId'),
    skillName: parseSkillName(skillMatch),
    scheduleId: isNewSchedule ? null : parseId(scheduleMatch, 'scheduleId'),
    isJustCreated: Boolean(location.state?.isJustCreated),
    showChat,
    showBots,
    showBot,
    showBotMemory,
    showBotSkills,
    closeBotSkill,
    showRoutines,
    showSchedules,
    showSchedule,
    showNewSchedule,
  }
}

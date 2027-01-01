import { useBotMentions } from '../useBotMentions/useBotMentions.js'
import { useBotSkillCommands } from '../useBotSkillCommands/useBotSkillCommands.js'
import { useSkillCompletion } from '../useSkillCompletion/useSkillCompletion.js'

export function useInstructionMenus({ token, onLogout, bot, bots, field }) {
  const mentions = useBotMentions({ bots, ownBotId: bot.id, ...field })
  const botSkills = useBotSkillCommands(token, { botId: bot.id, onLogout })
  const skillCommands = useSkillCompletion({ skills: botSkills.skills, ...field })
  const menus = [mentions, skillCommands]
  const openMenu = menus.find(menu => menu.isOpen) ?? null

  function track(value) {
    menus.forEach(menu => menu.track(value))
  }

  function handleKeyDown(event) {
    openMenu?.onKeyDown(event)
  }

  function handleSelectionChange(event) {
    menus.forEach(menu => menu.onSelectionChange(event))
  }

  function dismiss() {
    menus.forEach(menu => menu.dismiss())
  }

  return {
    mentions,
    skillCommands,
    isMentionMenuOpen: openMenu === mentions,
    isSkillMenuOpen: openMenu === skillCommands,
    track,
    onKeyDown: handleKeyDown,
    onSelectionChange: handleSelectionChange,
    dismiss,
  }
}

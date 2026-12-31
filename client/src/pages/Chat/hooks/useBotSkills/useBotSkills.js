import { deleteBotSkill, getBotSkills } from '../../../../services/services.js'
import { useBotCollection } from '../useBotCollection/useBotCollection.js'

const NO_SKILLS = []

export function useBotSkills(token, botId, onLogout) {
  const { data, loading, error, reload, isBusy, actionError, perform } = useBotCollection(getBotSkills, {
    token,
    botId,
    onLogout,
  })

  function remove(name) {
    return perform(() => deleteBotSkill(token, botId, name))
  }

  return { skills: data?.skills ?? NO_SKILLS, loading, error, reload, isBusy, actionError, remove }
}

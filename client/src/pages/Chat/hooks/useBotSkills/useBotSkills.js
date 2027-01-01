import { deleteBotSkill, getBotSkills } from '../../../../services/services.js'
import { useBotCollection } from '../useBotCollection/useBotCollection.js'

const NO_SKILLS = []

export function useBotSkills(token, botId, onLogout) {
  const { data, loading, error, isBusy, actionError, perform, reload } = useBotCollection(getBotSkills, {
    token,
    botId,
    onLogout,
  })

  function remove(name) {
    return perform(() => deleteBotSkill(token, botId, name))
  }

  return { skills: data?.skills ?? NO_SKILLS, loading, error, isBusy, actionError, remove, reload }
}

import { clearBotMemories, deleteBotMemory, getBotMemories } from '../../../../services/services.js'
import { useBotCollection } from '../useBotCollection/useBotCollection.js'

const NO_MEMORIES = []

export function useBotMemories(token, botId, onLogout) {
  const { data, loading, error, isBusy, actionError, perform } = useBotCollection(getBotMemories, {
    token,
    botId,
    onLogout,
  })

  function forget(memoryId) {
    return perform(() => deleteBotMemory(token, botId, memoryId))
  }

  function forgetAll() {
    return perform(() => clearBotMemories(token, botId))
  }

  return { memories: data?.memories ?? NO_MEMORIES, loading, error, isBusy, actionError, forget, forgetAll }
}

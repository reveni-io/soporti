import { withConversationLock } from '../sessions/conversation-lock.js'
import { LLM_CHANNEL_BOTS } from '../constants.js'

export function buildBotTurnItems(note, answer) {
  return [
    { type: 'message', role: 'user', content: note },
    { type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: answer }] },
  ]
}

export async function appendToBotChat(conversationStore, { conversationId, session }, { parts, items = [] }) {
  await withConversationLock(conversationId, () => {
    return conversationStore.saveTurn(conversationId, {
      lastResponseId: null,
      session,
      channel: LLM_CHANNEL_BOTS,
      unpersistedItems: items,
      uiMessages: [{ role: 'assistant', parts }],
    })
  })
}

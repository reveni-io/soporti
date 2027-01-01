import { useCallback, useState } from 'react'
import { useCaretMenu } from '../useCaretMenu/useCaretMenu.js'

const MENTION_QUERY_RE = /(?:^|\s)@([^\s@]*)$/
const NAME_TAIL_RE = /^[^\s@]*/

function mentionText(bot) {
  return `@${bot.name}`
}

export function useBotMentions({ bots, ownBotId = null, value, onChange, textareaRef }) {
  const [pickedIds, setPickedIds] = useState([])
  const reset = useCallback(() => setPickedIds([]), [])

  const mentionable = bots.filter(bot => bot.id !== ownBotId)

  function findCandidates(query) {
    const lowered = query.toLowerCase()

    return mentionable.filter(bot => bot.name.toLowerCase().includes(lowered))
  }

  function handlePick(bot) {
    setPickedIds(ids => (ids.includes(bot.id) ? ids : [...ids, bot.id]))
  }

  const menu = useCaretMenu({
    value,
    onChange,
    textareaRef,
    queryRe: MENTION_QUERY_RE,
    tailRe: NAME_TAIL_RE,
    textFor: mentionText,
    findCandidates,
    onPick: handlePick,
  })

  function mentionsIn(text) {
    return mentionable
      .filter(bot => pickedIds.includes(bot.id) && text.includes(mentionText(bot)))
      .map(bot => ({ botId: bot.id, name: bot.name }))
  }

  return { ...menu, mentionsIn, reset }
}

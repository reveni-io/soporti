import { useCallback, useEffect, useRef, useState } from 'react'

const MENTION_QUERY_RE = /(?:^|\s)@([^\s@]*)$/
const NAME_TAIL_RE = /^[^\s@]*/

function findMentionQuery(text, caret) {
  const match = text.slice(0, caret).match(MENTION_QUERY_RE)
  if (!match) return null

  const query = match[1]

  return { start: caret - query.length - 1, query: query.toLowerCase() }
}

function mentionText(bot) {
  return `@${bot.name}`
}

export function useBotMentions({ bots, ownBotId = null, value, onChange, textareaRef }) {
  const [caret, setCaret] = useState(null)
  const [isDismissed, setIsDismissed] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [pickedIds, setPickedIds] = useState([])
  const pendingCaret = useRef(null)
  const reset = useCallback(() => setPickedIds([]), [])

  const mentionable = bots.filter(bot => bot.id !== ownBotId)
  const mention = caret === null ? null : findMentionQuery(value, caret)
  const candidates = mention ? mentionable.filter(bot => bot.name.toLowerCase().includes(mention.query)) : []
  const isOpen = candidates.length > 0 && !isDismissed
  const highlightedIndex = Math.min(activeIndex, candidates.length - 1)

  useEffect(() => {
    const textarea = textareaRef.current
    if (pendingCaret.current === null || !textarea) return

    textarea.focus()
    textarea.setSelectionRange(pendingCaret.current, pendingCaret.current)
    pendingCaret.current = null
  }, [value, caret, textareaRef])

  function track(nextValue) {
    setCaret(textareaRef.current?.selectionStart ?? nextValue.length)
    setIsDismissed(false)
    setActiveIndex(0)
  }

  function handleSelectionChange(event) {
    setCaret(event.target.selectionStart)
  }

  function select(bot) {
    const rest = value.slice(caret).replace(NAME_TAIL_RE, '')
    const inserted = rest.startsWith(' ') ? mentionText(bot) : `${mentionText(bot)} `
    const nextCaret = mention.start + mentionText(bot).length + 1

    pendingCaret.current = nextCaret
    setCaret(nextCaret)
    setPickedIds(ids => (ids.includes(bot.id) ? ids : [...ids, bot.id]))
    onChange(value.slice(0, mention.start) + inserted + rest)
  }

  const keyActions = {
    ArrowDown: () => setActiveIndex(Math.min(highlightedIndex + 1, candidates.length - 1)),
    ArrowUp: () => setActiveIndex(Math.max(highlightedIndex - 1, 0)),
    Enter: () => select(candidates[highlightedIndex]),
    Tab: () => select(candidates[highlightedIndex]),
    Escape: () => setIsDismissed(true),
  }

  function handleKeyDown(event) {
    const action = keyActions[event.key]
    if (!isOpen || !action) return false

    event.preventDefault()
    action()

    return true
  }

  function mentionsIn(text) {
    return mentionable
      .filter(bot => pickedIds.includes(bot.id) && text.includes(mentionText(bot)))
      .map(bot => ({ botId: bot.id, name: bot.name }))
  }

  return {
    isOpen,
    candidates,
    activeIndex: highlightedIndex,
    track,
    select,
    mentionsIn,
    onKeyDown: handleKeyDown,
    onSelectionChange: handleSelectionChange,
    dismiss: () => setIsDismissed(true),
    reset,
  }
}

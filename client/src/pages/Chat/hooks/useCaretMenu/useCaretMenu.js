import { useEffect, useRef, useState } from 'react'

function findQuery(text, caret, queryRe) {
  const match = text.slice(0, caret).match(queryRe)

  if (!match) return null

  const query = match[1]

  return { start: caret - query.length - 1, query }
}

export function useCaretMenu({ value, onChange, textareaRef, queryRe, tailRe, textFor, findCandidates, onPick }) {
  const [caret, setCaret] = useState(null)
  const [isDismissed, setIsDismissed] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const pendingCaret = useRef(null)

  const found = caret === null ? null : findQuery(value, caret, queryRe)
  const candidates = found ? findCandidates(found.query) : []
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

  function select(item) {
    const text = textFor(item)
    const rest = value.slice(caret).replace(tailRe, '')
    const inserted = rest.startsWith(' ') ? text : `${text} `
    const nextCaret = found.start + text.length + 1

    pendingCaret.current = nextCaret
    setCaret(nextCaret)
    onPick?.(item)
    onChange(value.slice(0, found.start) + inserted + rest)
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

  return {
    isOpen,
    candidates,
    activeIndex: highlightedIndex,
    track,
    select,
    onKeyDown: handleKeyDown,
    onSelectionChange: handleSelectionChange,
    dismiss: () => setIsDismissed(true),
  }
}

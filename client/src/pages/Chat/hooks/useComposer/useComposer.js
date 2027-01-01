import { useEffect, useRef, useState } from 'react'
import { SKILL_COMMAND_RE } from '../../../../constants.js'
import { useBotMentions } from '../useBotMentions/useBotMentions.js'
import { groupSkills, launchableSkills, launchedSkill } from '../../skill-groups.js'

const MAX_TEXTAREA_HEIGHT = 200

export function useComposer({
  skills,
  botSkills = [],
  bots = [],
  ownBotId = null,
  isLoading,
  hasSourcesSelected,
  isUploading,
  onSend,
  initialInput = '',
  conversationKey,
}) {
  const [input, setInput] = useState(initialInput)
  const [menuDismissed, setMenuDismissed] = useState(false)
  const [menuIndex, setMenuIndex] = useState(0)
  const textareaRef = useRef(null)
  const highlightRef = useRef(null)
  const draftedFor = useRef(conversationKey)
  const wasLoading = useRef(isLoading)
  const mentions = useBotMentions({ bots, ownBotId, value: input, onChange: setInput, textareaRef })
  const resetMentions = mentions.reset

  useEffect(() => {
    if (draftedFor.current === conversationKey) return

    draftedFor.current = conversationKey
    setInput('')
    resetMentions()
  }, [conversationKey, resetMentions])

  useEffect(() => {
    const finishedLoading = wasLoading.current && !isLoading
    wasLoading.current = isLoading
    if (!finishedLoading) return

    const active = document.activeElement
    if (active !== document.body && active !== textareaRef.current) return

    textareaRef.current?.focus()
  }, [isLoading])

  function syncHighlightScroll() {
    if (highlightRef.current && textareaRef.current) {
      highlightRef.current.scrollTop = textareaRef.current.scrollTop
    }
  }

  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return

    textarea.style.height = 'auto'
    textarea.style.height = Math.min(textarea.scrollHeight, MAX_TEXTAREA_HEIGHT) + 'px'
    syncHighlightScroll()
  }, [input])

  const launchable = launchableSkills(skills, botSkills)
  const command = launchable.length > 0 ? input.match(SKILL_COMMAND_RE) : null
  const invokedSkill = command ? (launchable.find(skill => skill.name === command[1]) ?? null) : null
  const menuOpen = Boolean(command) && command[2] === undefined && !menuDismissed
  const matchingSkills = menuOpen ? launchable.filter(skill => skill.name.startsWith(command[1])) : []

  const commandPrefix = invokedSkill ? `/${invokedSkill.name}` : ''
  const messageText = invokedSkill ? input.slice(commandPrefix.length).trim() : input.trim()
  const canSend = Boolean(messageText) && hasSourcesSelected && !isUploading

  function fill(text) {
    setInput(text)
    textareaRef.current?.focus()
  }

  function handleChange(event) {
    setInput(event.target.value)
    setMenuDismissed(false)
    setMenuIndex(0)
    mentions.track(event.target.value)
  }

  function handleBlur() {
    setMenuDismissed(true)
    mentions.dismiss()
  }

  function selectSkill(skill) {
    fill(`/${skill.name} `)
  }

  function handleSubmit(event) {
    event.preventDefault()
    if (!messageText || isLoading || !hasSourcesSelected || isUploading) return

    onSend(messageText, {
      skills: invokedSkill ? [launchedSkill(invokedSkill)] : [],
      mentions: mentions.mentionsIn(messageText),
    })
    setInput('')
    mentions.reset()
  }

  function handleKeyDown(event) {
    const navigable = matchingSkills.length > 0

    if (mentions.onKeyDown(event)) return
    if (menuOpen && event.key === 'Escape') {
      event.preventDefault()
      setMenuDismissed(true)
      return
    }
    if (navigable && event.key === 'ArrowDown') {
      event.preventDefault()
      setMenuIndex(index => Math.min(index + 1, matchingSkills.length - 1))
      return
    }
    if (navigable && event.key === 'ArrowUp') {
      event.preventDefault()
      setMenuIndex(index => Math.max(index - 1, 0))
      return
    }
    if (navigable && (event.key === 'Enter' || event.key === 'Tab')) {
      event.preventDefault()
      selectSkill(matchingSkills[menuIndex])
      return
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      handleSubmit(event)
    }
  }

  return {
    input,
    textareaRef,
    highlightRef,
    commandPrefix,
    canSend,
    menuOpen,
    skillGroups: groupSkills(matchingSkills),
    menuIndex,
    mentionMenu: {
      isOpen: mentions.isOpen,
      bots: mentions.candidates,
      activeIndex: mentions.activeIndex,
      onSelect: mentions.select,
    },
    onChange: handleChange,
    onKeyDown: handleKeyDown,
    onSubmit: handleSubmit,
    onSelectSkill: selectSkill,
    onSelectionChange: mentions.onSelectionChange,
    onBlur: handleBlur,
    onScroll: syncHighlightScroll,
    fill,
  }
}

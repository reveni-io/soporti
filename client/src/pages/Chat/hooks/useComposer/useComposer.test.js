import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useComposer } from './useComposer.js'

const SKILLS = [
  { id: 1, name: 'triage-ticket', description: 'Triage a ticket' },
  { id: 2, name: 'trace-order' },
  { id: 3, name: 'review-pr' },
]

const BOT_SKILLS = [
  { id: 1, name: 'refund-reply', whenToUse: 'Answer a refund request.', updatedAt: '2026-12-31T10:00:00Z' },
  { id: 7, name: 'trace-order', whenToUse: 'Find where an order is.', updatedAt: '2026-12-31T10:00:00Z' },
]

const LEGAL = { id: 4, name: 'Legal', avatarSeed: 'legal' }
const PAYMENTS = { id: 5, name: 'Payments', avatarSeed: 'payments' }
const BOTS = [LEGAL, PAYMENTS]

function setup({
  skills = SKILLS,
  botSkills = [],
  bots = [],
  ownBotId = null,
  isLoading = false,
  hasSourcesSelected = true,
  onSend = vi.fn(),
  initialInput = '',
} = {}) {
  const view = renderHook(() =>
    useComposer({ skills, botSkills, bots, ownBotId, isLoading, hasSourcesSelected, onSend, initialInput })
  )
  const type = value => act(() => view.result.current.onChange({ target: { value } }))
  return { ...view, type, onSend }
}

function keyEvent(key, extra = {}) {
  return { key, preventDefault: vi.fn(), shiftKey: false, ...extra }
}

describe('useComposer', () => {
  it('sends the typed text with no skills attached', () => {
    const { result, type, onSend } = setup()

    type('  how do refunds work?  ')
    act(() => result.current.onSubmit({ preventDefault: vi.fn() }))

    expect(onSend).toHaveBeenCalledWith('how do refunds work?', { skills: [], mentions: [] })
    expect(result.current.input).toBe('')
  })

  it('clears the draft when another conversation is displayed', () => {
    const { result, rerender } = renderHook(
      ({ conversationKey }) =>
        useComposer({ skills: SKILLS, hasSourcesSelected: true, onSend: vi.fn(), conversationKey }),
      { initialProps: { conversationKey: 'chat-1' } }
    )

    act(() => result.current.onChange({ target: { value: 'half written question' } }))
    expect(result.current.input).toBe('half written question')

    rerender({ conversationKey: 'chat-2' })

    expect(result.current.input).toBe('')
  })

  it('keeps the question it was opened with on the conversation it belongs to', () => {
    const { result, rerender } = renderHook(
      ({ conversationKey }) =>
        useComposer({
          skills: SKILLS,
          hasSourcesSelected: true,
          onSend: vi.fn(),
          initialInput: 'why did that refund fail?',
          conversationKey,
        }),
      { initialProps: { conversationKey: 'chat-1' } }
    )

    expect(result.current.input).toBe('why did that refund fail?')

    rerender({ conversationKey: 'chat-1' })

    expect(result.current.input).toBe('why did that refund fail?')
  })

  it('starts from the initial input it is given and sends it untouched', () => {
    const { result, onSend } = setup({ initialInput: 'why did that refund fail?' })

    expect(result.current.input).toBe('why did that refund fail?')
    expect(result.current.canSend).toBe(true)

    act(() => result.current.onSubmit({ preventDefault: vi.fn() }))

    expect(onSend).toHaveBeenCalledWith('why did that refund fail?', { skills: [], mentions: [] })
  })

  it('strips the command prefix and attaches the invoked skill', () => {
    const { result, type, onSend } = setup()

    type('/trace-order 1024')
    expect(result.current.commandPrefix).toBe('/trace-order')

    act(() => result.current.onSubmit({ preventDefault: vi.fn() }))

    expect(onSend).toHaveBeenCalledWith('1024', { skills: [{ id: 2, name: 'trace-order' }], mentions: [] })
  })

  it('refuses to send while loading, without sources, or with an empty message', () => {
    const loading = setup({ isLoading: true })
    loading.type('hello')
    act(() => loading.result.current.onSubmit({ preventDefault: vi.fn() }))
    expect(loading.onSend).not.toHaveBeenCalled()

    const noSources = setup({ hasSourcesSelected: false })
    noSources.type('hello')
    expect(noSources.result.current.canSend).toBe(false)
    act(() => noSources.result.current.onSubmit({ preventDefault: vi.fn() }))
    expect(noSources.onSend).not.toHaveBeenCalled()

    const empty = setup()
    empty.type('   ')
    act(() => empty.result.current.onSubmit({ preventDefault: vi.fn() }))
    expect(empty.onSend).not.toHaveBeenCalled()
  })

  it('opens the menu with the skills matching the partial command', () => {
    const { result, type } = setup()

    type('/tr')

    expect(result.current.menuOpen).toBe(true)
    expect(result.current.skillGroups).toEqual([
      {
        key: 'user',
        title: null,
        offset: 0,
        skills: [
          { id: 1, name: 'triage-ticket', description: 'Triage a ticket' },
          { id: 2, name: 'trace-order' },
        ],
      },
    ])
  })

  describe('in the chat of a bot', () => {
    it('lists the skills of the bot first and then those of the user, each group under its title', () => {
      const { result, type } = setup({ botSkills: BOT_SKILLS })

      type('/')

      expect(result.current.skillGroups.map(group => group.title)).toEqual(["This bot's skills", 'Your skills'])
      expect(result.current.skillGroups[0].skills).toEqual([
        { id: 1, name: 'refund-reply', description: 'Answer a refund request.', isBotSkill: true },
        { id: 7, name: 'trace-order', description: 'Find where an order is.', isBotSkill: true },
      ])
      expect(result.current.skillGroups[1].skills.map(skill => skill.name)).toEqual(['triage-ticket', 'review-pr'])
    })

    it('leaves out a skill of the user with the name of a skill of the bot, which is the one sent', () => {
      const { result, type, onSend } = setup({ botSkills: BOT_SKILLS })

      type('/trace-order 1024')
      act(() => result.current.onSubmit({ preventDefault: vi.fn() }))

      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend).toHaveBeenCalledWith('1024', { skills: [{ name: 'trace-order', isBotSkill: true }], mentions: [] })
    })

    it('shows the matching skills without titles when they all come from one group', () => {
      const { result, type } = setup({ botSkills: BOT_SKILLS })

      type('/ref')

      expect(result.current.skillGroups).toEqual([
        {
          key: 'bot',
          title: null,
          offset: 0,
          skills: [{ id: 1, name: 'refund-reply', description: 'Answer a refund request.', isBotSkill: true }],
        },
      ])
    })

    it('opens the menu with only the skills of the bot when the user has none', () => {
      const { result, type } = setup({ skills: [], botSkills: BOT_SKILLS })

      type('/')

      expect(result.current.menuOpen).toBe(true)
      expect(result.current.skillGroups).toHaveLength(1)
      expect(result.current.skillGroups[0].title).toBeNull()
      expect(result.current.skillGroups[0].skills.map(skill => skill.name)).toEqual(['refund-reply', 'trace-order'])
    })

    it('moves from the skills of the bot to those of the user with the arrows and completes the highlighted one', () => {
      const { result, type } = setup({ botSkills: BOT_SKILLS })
      type('/')

      act(() => result.current.onKeyDown(keyEvent('ArrowDown')))
      act(() => result.current.onKeyDown(keyEvent('ArrowDown')))
      expect(result.current.menuIndex).toBe(2)

      act(() => result.current.onKeyDown(keyEvent('Enter')))
      expect(result.current.input).toBe('/triage-ticket ')
    })

    it('sends a skill of the user launched in the chat of a bot with its id', () => {
      const { result, type, onSend } = setup({ botSkills: BOT_SKILLS })

      type('/review-pr #42')
      act(() => result.current.onSubmit({ preventDefault: vi.fn() }))

      expect(onSend).toHaveBeenCalledTimes(1)
      expect(onSend).toHaveBeenCalledWith('#42', { skills: [{ id: 3, name: 'review-pr' }], mentions: [] })
    })
  })

  it('closes the menu once the command is complete', () => {
    const { result, type } = setup()

    type('/trace-order ')

    expect(result.current.menuOpen).toBe(false)
  })

  it('never opens the menu when there are no skills', () => {
    const { result, type } = setup({ skills: [] })

    type('/tr')

    expect(result.current.menuOpen).toBe(false)
    expect(result.current.commandPrefix).toBe('')
  })

  it('walks the menu with the arrow keys and clamps at both ends', () => {
    const { result, type } = setup()
    type('/tr')

    act(() => result.current.onKeyDown(keyEvent('ArrowUp')))
    expect(result.current.menuIndex).toBe(0)

    act(() => result.current.onKeyDown(keyEvent('ArrowDown')))
    expect(result.current.menuIndex).toBe(1)

    act(() => result.current.onKeyDown(keyEvent('ArrowDown')))
    expect(result.current.menuIndex).toBe(1)

    act(() => result.current.onKeyDown(keyEvent('ArrowUp')))
    expect(result.current.menuIndex).toBe(0)
  })

  it('completes the highlighted skill with Enter instead of sending', () => {
    const { result, type, onSend } = setup()
    type('/tr')

    act(() => result.current.onKeyDown(keyEvent('ArrowDown')))
    act(() => result.current.onKeyDown(keyEvent('Enter')))

    expect(result.current.input).toBe('/trace-order ')
    expect(onSend).not.toHaveBeenCalled()
  })

  it('completes the highlighted skill with Tab', () => {
    const { result, type } = setup()
    type('/tr')

    act(() => result.current.onKeyDown(keyEvent('Tab')))

    expect(result.current.input).toBe('/triage-ticket ')
  })

  it('sends on Enter when the menu is not navigable', () => {
    const { result, type, onSend } = setup()
    type('plain question')

    act(() => result.current.onKeyDown(keyEvent('Enter')))

    expect(onSend).toHaveBeenCalledWith('plain question', { skills: [], mentions: [] })
  })

  it('does not send on shift+Enter', () => {
    const { result, type, onSend } = setup()
    type('plain question')

    act(() => result.current.onKeyDown(keyEvent('Enter', { shiftKey: true })))

    expect(onSend).not.toHaveBeenCalled()
  })

  it('dismisses the menu with Escape and on blur, and reopens it on the next keystroke', () => {
    const { result, type } = setup()
    type('/tr')

    act(() => result.current.onKeyDown(keyEvent('Escape')))
    expect(result.current.menuOpen).toBe(false)

    type('/tra')
    expect(result.current.menuOpen).toBe(true)

    act(() => result.current.onBlur())
    expect(result.current.menuOpen).toBe(false)
  })

  it('returns the focus to the textarea once the response finishes', () => {
    const textarea = document.createElement('textarea')
    document.body.appendChild(textarea)
    const { result, rerender } = renderHook(
      ({ isLoading }) => useComposer({ skills: SKILLS, isLoading, hasSourcesSelected: true, onSend: vi.fn() }),
      { initialProps: { isLoading: true } }
    )
    result.current.textareaRef.current = textarea

    rerender({ isLoading: false })

    expect(document.activeElement).toBe(textarea)
    textarea.remove()
  })

  it('leaves the focus alone when the user is typing somewhere else as the response finishes', () => {
    const textarea = document.createElement('textarea')
    const other = document.createElement('input')
    document.body.append(textarea, other)
    other.focus()
    const { result, rerender } = renderHook(
      ({ isLoading }) => useComposer({ skills: SKILLS, isLoading, hasSourcesSelected: true, onSend: vi.fn() }),
      { initialProps: { isLoading: true } }
    )
    result.current.textareaRef.current = textarea

    rerender({ isLoading: false })

    expect(document.activeElement).toBe(other)
    textarea.remove()
    other.remove()
  })

  it('does not grab the focus while the response is still running or when it has not started', () => {
    const textarea = document.createElement('textarea')
    document.body.appendChild(textarea)
    const { result, rerender } = renderHook(
      ({ isLoading }) => useComposer({ skills: SKILLS, isLoading, hasSourcesSelected: true, onSend: vi.fn() }),
      { initialProps: { isLoading: false } }
    )
    result.current.textareaRef.current = textarea

    rerender({ isLoading: true })
    expect(document.activeElement).toBe(document.body)

    rerender({ isLoading: true })
    expect(document.activeElement).toBe(document.body)

    textarea.remove()
  })

  it('fills the input from an example', () => {
    const { result } = setup()

    act(() => result.current.fill('Show a chart of signups'))

    expect(result.current.input).toBe('Show a chart of signups')
  })

  it('opens the mention menu with the other bots and sends the ones picked that are still in the message', () => {
    const { result, type, onSend } = setup({ bots: BOTS })

    type('Send this to @le')
    expect(result.current.mentionMenu.isOpen).toBe(true)
    expect(result.current.mentionMenu.bots).toEqual([LEGAL])

    act(() => result.current.mentionMenu.onSelect(LEGAL))
    expect(result.current.input).toBe('Send this to @Legal ')

    type('Send this to @Legal now')
    act(() => result.current.onSubmit({ preventDefault: vi.fn() }))

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith('Send this to @Legal now', {
      skills: [],
      mentions: [{ botId: 4, name: 'Legal' }],
    })
    expect(result.current.input).toBe('')
  })

  it('lets the mention menu take Enter instead of sending', () => {
    const { result, type, onSend } = setup({ bots: BOTS })
    type('Ask @')

    act(() => result.current.onKeyDown(keyEvent('ArrowDown')))
    act(() => result.current.onKeyDown(keyEvent('Enter')))

    expect(onSend).not.toHaveBeenCalled()
    expect(result.current.input).toBe('Ask @Payments ')
  })

  it('does not offer the bot the chat belongs to', () => {
    const { result, type } = setup({ bots: BOTS, ownBotId: 4 })

    type('@')

    expect(result.current.mentionMenu.bots).toEqual([PAYMENTS])
  })

  it('forgets the picked bots once the message is sent', () => {
    const { result, type, onSend } = setup({ bots: BOTS })
    type('@le')
    act(() => result.current.mentionMenu.onSelect(LEGAL))
    act(() => result.current.onSubmit({ preventDefault: vi.fn() }))

    type('@Legal again')
    act(() => result.current.onSubmit({ preventDefault: vi.fn() }))

    expect(onSend).toHaveBeenLastCalledWith('@Legal again', { skills: [], mentions: [] })
  })

  it('forgets the picked bots when another conversation is displayed', () => {
    const onSend = vi.fn()
    const { result, rerender } = renderHook(
      ({ conversationKey }) =>
        useComposer({ skills: [], bots: BOTS, hasSourcesSelected: true, onSend, conversationKey }),
      { initialProps: { conversationKey: 'chat-1' } }
    )
    act(() => result.current.onChange({ target: { value: '@le' } }))
    act(() => result.current.mentionMenu.onSelect(LEGAL))

    rerender({ conversationKey: 'chat-2' })
    act(() => result.current.onChange({ target: { value: '@Legal' } }))
    act(() => result.current.onSubmit({ preventDefault: vi.fn() }))

    expect(onSend).toHaveBeenCalledWith('@Legal', { skills: [], mentions: [] })
  })

  it('closes the mention menu on blur', () => {
    const { result, type } = setup({ bots: BOTS })
    type('@')

    act(() => result.current.onBlur())

    expect(result.current.mentionMenu.isOpen).toBe(false)
  })

  it('cannot send while an attachment is still uploading', () => {
    const onSend = vi.fn()
    const { result } = renderHook(() =>
      useComposer({ skills: [], isLoading: false, hasSourcesSelected: true, isUploading: true, onSend })
    )

    act(() => result.current.onChange({ target: { value: 'summarize it' } }))
    expect(result.current.canSend).toBe(false)

    act(() => result.current.onSubmit({ preventDefault: () => {} }))

    expect(onSend).not.toHaveBeenCalled()
  })
})

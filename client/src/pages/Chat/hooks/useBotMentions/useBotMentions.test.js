import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { renderHook, act } from '@testing-library/react'
import { useBotMentions } from './useBotMentions.js'

const LEGAL = { id: 1, name: 'Legal', avatarSeed: 'legal' }
const PAYMENTS = { id: 2, name: 'Payments', avatarSeed: 'payments' }
const RELEASES = { id: 3, name: 'Release notes', avatarSeed: 'releases' }
const BOTS = [LEGAL, PAYMENTS, RELEASES]

const DETACHED_TEXTAREA = { current: null }

function useMentionField({ bots, ownBotId = null, initialValue = '', textareaRef = DETACHED_TEXTAREA }) {
  const [value, setValue] = useState(initialValue)
  const mentions = useBotMentions({ bots, ownBotId, value, onChange: setValue, textareaRef })

  return { value, setValue, mentions }
}

function type(result, text) {
  act(() => {
    result.current.setValue(text)
    result.current.mentions.track(text)
  })
}

function press(result, key) {
  const event = { key, preventDefault: vi.fn() }
  let handled
  act(() => {
    handled = result.current.mentions.onKeyDown(event)
  })

  return { handled, event }
}

function candidateNames(result) {
  return result.current.mentions.candidates.map(bot => bot.name)
}

describe('useBotMentions', () => {
  it('stays closed until the user types', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS, initialValue: '@' }))

    expect(result.current.mentions.isOpen).toBe(false)
  })

  it('lists every bot on a bare @ at the start of the text or after a space', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))

    type(result, '@')
    expect(result.current.mentions.isOpen).toBe(true)
    expect(candidateNames(result)).toEqual(['Legal', 'Payments', 'Release notes'])

    type(result, 'Send this to @')
    expect(candidateNames(result)).toEqual(['Legal', 'Payments', 'Release notes'])
  })

  it('filters the bots by the name typed after the @, ignoring case', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))

    type(result, 'Send this to @LE')

    expect(candidateNames(result)).toEqual(['Legal', 'Release notes'])
  })

  it('does not open for an @ inside a word, like an email address', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))

    type(result, 'Write to support@acme')

    expect(result.current.mentions.isOpen).toBe(false)
  })

  it('stays closed when no bot matches or there are no other bots', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, '@zzz')
    expect(result.current.mentions.isOpen).toBe(false)

    const lonely = renderHook(() => useMentionField({ bots: [LEGAL], ownBotId: 1 }))
    type(lonely.result, '@')
    expect(lonely.result.current.mentions.isOpen).toBe(false)
  })

  it('never lists the bot the text belongs to', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS, ownBotId: 1 }))

    type(result, '@')

    expect(candidateNames(result)).toEqual(['Payments', 'Release notes'])
  })

  it('replaces the typed name with the full mention and a space', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))

    type(result, 'Send this to @leg')
    act(() => result.current.mentions.select(LEGAL))

    expect(result.current.value).toBe('Send this to @Legal ')
    expect(result.current.mentions.isOpen).toBe(false)
  })

  it('replaces the whole typed name when the caret sits inside it', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, 'Ask @Legxx please')

    act(() => result.current.mentions.onSelectionChange({ target: { selectionStart: 7 } }))
    act(() => result.current.mentions.select(LEGAL))

    expect(result.current.value).toBe('Ask @Legal please')
  })

  it('puts the caret after the mention even when picking it leaves the text as it was', () => {
    const textarea = document.createElement('textarea')
    textarea.value = 'Ask @Legal please'
    document.body.append(textarea)
    const textareaRef = { current: textarea }
    const { result } = renderHook(() => useMentionField({ bots: BOTS, initialValue: 'Ask @Legal please', textareaRef }))

    act(() => result.current.mentions.onSelectionChange({ target: { selectionStart: 10 } }))
    act(() => result.current.mentions.select(LEGAL))

    expect(result.current.value).toBe('Ask @Legal please')
    expect(textarea.selectionStart).toBe(11)
    textarea.remove()
  })

  it('walks the bots with the arrow keys, clamps at both ends and picks with Enter', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, '@')

    press(result, 'ArrowUp')
    expect(result.current.mentions.activeIndex).toBe(0)
    press(result, 'ArrowDown')
    press(result, 'ArrowDown')
    press(result, 'ArrowDown')
    expect(result.current.mentions.activeIndex).toBe(2)

    const { handled, event } = press(result, 'Enter')

    expect(handled).toBe(true)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(result.current.value).toBe('@Release notes ')
  })

  it('picks the highlighted bot with Tab', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, 'Ask @pay')

    press(result, 'Tab')

    expect(result.current.value).toBe('Ask @Payments ')
  })

  it('closes with Escape and opens again on the next keystroke', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, '@')

    press(result, 'Escape')
    expect(result.current.mentions.isOpen).toBe(false)

    type(result, '@l')
    expect(result.current.mentions.isOpen).toBe(true)
  })

  it('closes when dismissed, for example on blur', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, '@')

    act(() => result.current.mentions.dismiss())

    expect(result.current.mentions.isOpen).toBe(false)
  })

  it('leaves the keys alone while it is closed', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, 'hello')

    const { handled, event } = press(result, 'Enter')

    expect(handled).toBe(false)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(result.current.value).toBe('hello')
  })

  it('leaves the keys it does not use to the field', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, '@')

    const { handled, event } = press(result, 'a')

    expect(handled).toBe(false)
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it('follows the caret when it moves away from the mention', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, 'Ask @l')
    expect(result.current.mentions.isOpen).toBe(true)

    act(() => result.current.mentions.onSelectionChange({ target: { selectionStart: 2 } }))

    expect(result.current.mentions.isOpen).toBe(false)
  })

  it('reports only the picked bots whose mention is still in the text', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, '@leg')
    act(() => result.current.mentions.select(LEGAL))
    type(result, '@Legal and @pay')
    act(() => result.current.mentions.select(PAYMENTS))

    expect(result.current.mentions.mentionsIn('@Legal and @Payments please')).toEqual([
      { botId: 1, name: 'Legal' },
      { botId: 2, name: 'Payments' },
    ])
    expect(result.current.mentions.mentionsIn('only @Payments now')).toEqual([{ botId: 2, name: 'Payments' }])
    expect(result.current.mentions.mentionsIn('typed @Release notes by hand')).toEqual([])
  })

  it('forgets the picked bots on reset', () => {
    const { result } = renderHook(() => useMentionField({ bots: BOTS }))
    type(result, '@leg')
    act(() => result.current.mentions.select(LEGAL))

    act(() => result.current.mentions.reset())

    expect(result.current.mentions.mentionsIn('@Legal')).toEqual([])
  })
})

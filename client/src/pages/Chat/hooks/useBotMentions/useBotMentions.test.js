import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { renderHook, act } from '@testing-library/react'
import { useBotMentions } from './useBotMentions.js'

const LEGAL = { id: 1, name: 'Legal', avatarSeed: 'legal' }
const PAYMENTS = { id: 2, name: 'Payments', avatarSeed: 'payments' }
const RELEASES = { id: 3, name: 'Release notes', avatarSeed: 'releases' }
const BOTS = [LEGAL, PAYMENTS, RELEASES]

function setup({ bots = BOTS, ownBotId = null, initialValue = '' } = {}) {
  const textareaRef = { current: null }
  const view = renderHook(() => {
    const [value, setValue] = useState(initialValue)
    const mentions = useBotMentions({ bots, ownBotId, value, onChange: setValue, textareaRef })

    return { value, setValue, mentions }
  })

  function type(text) {
    act(() => {
      view.result.current.setValue(text)
      view.result.current.mentions.track(text)
    })
  }

  function press(key) {
    const event = { key, preventDefault: vi.fn() }
    let handled
    act(() => {
      handled = view.result.current.mentions.onKeyDown(event)
    })

    return { handled, event }
  }

  return { ...view, type, press }
}

function candidateNames(result) {
  return result.current.mentions.candidates.map(bot => bot.name)
}

describe('useBotMentions', () => {
  it('stays closed until the user types', () => {
    const { result } = setup({ initialValue: '@' })

    expect(result.current.mentions.isOpen).toBe(false)
  })

  it('lists every bot on a bare @ at the start of the text or after a space', () => {
    const { result, type } = setup()

    type('@')
    expect(result.current.mentions.isOpen).toBe(true)
    expect(candidateNames(result)).toEqual(['Legal', 'Payments', 'Release notes'])

    type('Send this to @')
    expect(candidateNames(result)).toEqual(['Legal', 'Payments', 'Release notes'])
  })

  it('filters the bots by the name typed after the @, ignoring case', () => {
    const { result, type } = setup()

    type('Send this to @LE')

    expect(candidateNames(result)).toEqual(['Legal', 'Release notes'])
  })

  it('does not open for an @ inside a word, like an email address', () => {
    const { result, type } = setup()

    type('Write to support@acme')

    expect(result.current.mentions.isOpen).toBe(false)
  })

  it('stays closed when no bot matches or there are no other bots', () => {
    const { result, type } = setup()
    type('@zzz')
    expect(result.current.mentions.isOpen).toBe(false)

    const lonely = setup({ bots: [LEGAL], ownBotId: 1 })
    lonely.type('@')
    expect(lonely.result.current.mentions.isOpen).toBe(false)
  })

  it('never lists the bot the text belongs to', () => {
    const { result, type } = setup({ ownBotId: 1 })

    type('@')

    expect(candidateNames(result)).toEqual(['Payments', 'Release notes'])
  })

  it('replaces the typed name with the full mention and a space', () => {
    const { result, type } = setup()

    type('Send this to @leg')
    act(() => result.current.mentions.select(LEGAL))

    expect(result.current.value).toBe('Send this to @Legal ')
    expect(result.current.mentions.isOpen).toBe(false)
  })

  it('replaces the whole typed name when the caret sits inside it', () => {
    const { result, type } = setup()
    type('Ask @Legxx please')

    act(() => result.current.mentions.onSelectionChange({ target: { selectionStart: 7 } }))
    act(() => result.current.mentions.select(LEGAL))

    expect(result.current.value).toBe('Ask @Legal please')
  })

  it('puts the caret after the mention even when picking it leaves the text as it was', () => {
    const textarea = document.createElement('textarea')
    textarea.value = 'Ask @Legal please'
    document.body.append(textarea)
    const textareaRef = { current: textarea }
    const { result } = renderHook(() => {
      const [value, setValue] = useState('Ask @Legal please')
      return { value, mentions: useBotMentions({ bots: BOTS, value, onChange: setValue, textareaRef }) }
    })

    act(() => result.current.mentions.onSelectionChange({ target: { selectionStart: 10 } }))
    act(() => result.current.mentions.select(LEGAL))

    expect(result.current.value).toBe('Ask @Legal please')
    expect(textarea.selectionStart).toBe(11)
    textarea.remove()
  })

  it('walks the bots with the arrow keys, clamps at both ends and picks with Enter', () => {
    const { result, type, press } = setup()
    type('@')

    press('ArrowUp')
    expect(result.current.mentions.activeIndex).toBe(0)
    press('ArrowDown')
    press('ArrowDown')
    press('ArrowDown')
    expect(result.current.mentions.activeIndex).toBe(2)

    const { handled, event } = press('Enter')

    expect(handled).toBe(true)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(result.current.value).toBe('@Release notes ')
  })

  it('picks the highlighted bot with Tab', () => {
    const { result, type, press } = setup()
    type('Ask @pay')

    press('Tab')

    expect(result.current.value).toBe('Ask @Payments ')
  })

  it('closes with Escape and opens again on the next keystroke', () => {
    const { result, type, press } = setup()
    type('@')

    press('Escape')
    expect(result.current.mentions.isOpen).toBe(false)

    type('@l')
    expect(result.current.mentions.isOpen).toBe(true)
  })

  it('closes when dismissed, for example on blur', () => {
    const { result, type } = setup()
    type('@')

    act(() => result.current.mentions.dismiss())

    expect(result.current.mentions.isOpen).toBe(false)
  })

  it('leaves the keys alone while it is closed', () => {
    const { result, type, press } = setup()
    type('hello')

    const { handled, event } = press('Enter')

    expect(handled).toBe(false)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(result.current.value).toBe('hello')
  })

  it('leaves the keys it does not use to the field', () => {
    const { type, press } = setup()
    type('@')

    const { handled, event } = press('a')

    expect(handled).toBe(false)
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it('follows the caret when it moves away from the mention', () => {
    const { result, type } = setup()
    type('Ask @l')
    expect(result.current.mentions.isOpen).toBe(true)

    act(() => result.current.mentions.onSelectionChange({ target: { selectionStart: 2 } }))

    expect(result.current.mentions.isOpen).toBe(false)
  })

  it('reports only the picked bots whose mention is still in the text', () => {
    const { result, type } = setup()
    type('@leg')
    act(() => result.current.mentions.select(LEGAL))
    type('@Legal and @pay')
    act(() => result.current.mentions.select(PAYMENTS))

    expect(result.current.mentions.mentionsIn('@Legal and @Payments please')).toEqual([
      { botId: 1, name: 'Legal' },
      { botId: 2, name: 'Payments' },
    ])
    expect(result.current.mentions.mentionsIn('only @Payments now')).toEqual([{ botId: 2, name: 'Payments' }])
    expect(result.current.mentions.mentionsIn('typed @Release notes by hand')).toEqual([])
  })

  it('forgets the picked bots on reset', () => {
    const { result, type } = setup()
    type('@leg')
    act(() => result.current.mentions.select(LEGAL))

    act(() => result.current.mentions.reset())

    expect(result.current.mentions.mentionsIn('@Legal')).toEqual([])
  })
})

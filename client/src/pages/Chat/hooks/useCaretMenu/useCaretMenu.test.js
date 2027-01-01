import { describe, it, expect, vi } from 'vitest'
import { useState } from 'react'
import { renderHook, act } from '@testing-library/react'
import { useCaretMenu } from './useCaretMenu.js'

const TAGS = ['urgent', 'unread', 'billing']
const TAG_QUERY_RE = /(?:^|\s)#([a-z]*)$/
const TAG_TAIL_RE = /^[a-z]*/
const DETACHED_TEXTAREA = { current: null }

function tagText(tag) {
  return `#${tag}`
}

function tagsStartingWith(query) {
  return TAGS.filter(tag => tag.startsWith(query))
}

function useField(syntax) {
  const [value, setValue] = useState('')
  const menu = useCaretMenu({ value, onChange: setValue, textareaRef: DETACHED_TEXTAREA, ...syntax })

  return { value, setValue, menu }
}

function type(result, text) {
  act(() => {
    result.current.setValue(text)
    result.current.menu.track(text)
  })
}

function press(result, key) {
  const event = { key, preventDefault: vi.fn() }
  let handled

  act(() => {
    handled = result.current.menu.onKeyDown(event)
  })

  return { handled, event }
}

describe('useCaretMenu', () => {
  it('offers the candidates for what follows the trigger before the caret', () => {
    const { result } = renderHook(() =>
      useField({ queryRe: TAG_QUERY_RE, tailRe: TAG_TAIL_RE, textFor: tagText, findCandidates: tagsStartingWith })
    )

    type(result, 'Look at #u')

    expect(result.current.menu.isOpen).toBe(true)
    expect(result.current.menu.candidates).toEqual(['urgent', 'unread'])
  })

  it('stays closed when nothing matches', () => {
    const { result } = renderHook(() =>
      useField({ queryRe: TAG_QUERY_RE, tailRe: TAG_TAIL_RE, textFor: tagText, findCandidates: tagsStartingWith })
    )

    type(result, 'Look at #z')

    expect(result.current.menu.isOpen).toBe(false)
  })

  it('moves with the arrows, replaces the typed part with the picked one and reports the pick', () => {
    const onPick = vi.fn()
    const { result } = renderHook(() =>
      useField({
        queryRe: TAG_QUERY_RE,
        tailRe: TAG_TAIL_RE,
        textFor: tagText,
        findCandidates: tagsStartingWith,
        onPick,
      })
    )

    type(result, 'Look at #u')
    press(result, 'ArrowDown')
    const { handled, event } = press(result, 'Enter')

    expect(handled).toBe(true)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(result.current.value).toBe('Look at #unread ')
    expect(onPick).toHaveBeenCalledTimes(1)
    expect(onPick).toHaveBeenCalledWith('unread')
  })

  it('closes with Escape and leaves every other key to the field', () => {
    const { result } = renderHook(() =>
      useField({ queryRe: TAG_QUERY_RE, tailRe: TAG_TAIL_RE, textFor: tagText, findCandidates: tagsStartingWith })
    )

    type(result, '#')

    expect(press(result, 'a').handled).toBe(false)
    press(result, 'Escape')
    expect(result.current.menu.isOpen).toBe(false)
    expect(press(result, 'Enter').handled).toBe(false)
  })
})

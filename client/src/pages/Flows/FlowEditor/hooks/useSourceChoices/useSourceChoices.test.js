import { describe, it, expect, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { FLOW_INTEGRATION_PREFIX } from '../../../../../constants.js'
import { useSourceChoices } from './useSourceChoices.js'

const SHOPIFY = `${FLOW_INTEGRATION_PREFIX}shopify`
const NOTION = `${FLOW_INTEGRATION_PREFIX}notion`

describe('useSourceChoices', () => {
  it('offers the sources a person can pick, all of them on until some are turned off', async () => {
    const integrations = [
      { id: 'shopify', name: 'Shopify', selectable: true },
      { id: 'notion', name: 'Notion', selectable: true },
      { id: 'web', name: 'Web', selectable: false },
    ]
    const onChange = vi.fn()

    const { result } = renderHook(() => useSourceChoices({ integrations, value: undefined, onChange }))

    expect(result.current.options).toEqual([
      { value: SHOPIFY, name: 'Shopify' },
      { value: NOTION, name: 'Notion' },
    ])
    expect(result.current.isPicked(NOTION)).toBe(true)

    await act(() => result.current.handleToggle(NOTION))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith([SHOPIFY])
  })

  it('stores turning every source back on as the empty list that means all, and never turns off the last one', async () => {
    const integrations = [
      { id: 'shopify', name: 'Shopify', selectable: true },
      { id: 'notion', name: 'Notion', selectable: true },
    ]
    const onChange = vi.fn()

    const { result } = renderHook(() => useSourceChoices({ integrations, value: [SHOPIFY], onChange }))

    expect(result.current.isPicked(NOTION)).toBe(false)

    await act(() => result.current.handleToggle(SHOPIFY))
    await act(() => result.current.handleToggle(NOTION))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('leaves out a stored source that can no longer be picked, so every source can be turned back on', async () => {
    const integrations = [
      { id: 'shopify', name: 'Shopify', selectable: true },
      { id: 'notion', name: 'Notion', selectable: true },
      { id: 'jira', name: 'Jira', selectable: false },
    ]
    const onChange = vi.fn()
    const jira = `${FLOW_INTEGRATION_PREFIX}jira`

    const { result } = renderHook(() => useSourceChoices({ integrations, value: [jira, SHOPIFY], onChange }))

    expect(result.current.isPicked(jira)).toBe(false)
    expect(result.current.isPicked(SHOPIFY)).toBe(true)

    await act(() => result.current.handleToggle(NOTION))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('shows no source on when none of the stored ones can be picked any more', async () => {
    const integrations = [{ id: 'notion', name: 'Notion', selectable: true }]
    const onChange = vi.fn()

    const { result } = renderHook(() => {
      return useSourceChoices({ integrations, value: [`${FLOW_INTEGRATION_PREFIX}jira`], onChange })
    })

    expect(result.current.isPicked(NOTION)).toBe(false)

    await act(() => result.current.handleToggle(NOTION))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('keeps a stored source that is not an integration, such as a repo, when a source is turned on', async () => {
    const integrations = [{ id: 'notion', name: 'Notion', selectable: true }]
    const onChange = vi.fn()
    const repo = 'acme/shop'

    const { result } = renderHook(() => {
      return useSourceChoices({ integrations, value: [repo, `${FLOW_INTEGRATION_PREFIX}jira`], onChange })
    })

    await act(() => result.current.handleToggle(NOTION))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith([repo, NOTION])
  })

  it('offers nothing while the sources load', () => {
    const { result } = renderHook(() => useSourceChoices({ integrations: null, value: [], onChange: vi.fn() }))

    expect(result.current.options).toEqual([])
  })
})

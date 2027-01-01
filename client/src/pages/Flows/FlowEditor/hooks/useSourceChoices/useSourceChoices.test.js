import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { FLOW_INTEGRATION_PREFIX } from '../../../../../constants.js'
import { useSourceChoices } from './useSourceChoices.js'

const SHOPIFY = `${FLOW_INTEGRATION_PREFIX}shopify`
const NOTION = `${FLOW_INTEGRATION_PREFIX}notion`

describe('useSourceChoices', () => {
  it('offers the sources a person can pick, all of them on until some are turned off', () => {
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

    result.current.handleToggle(NOTION)

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith([SHOPIFY])
  })

  it('stores turning every source back on as the empty list that means all, and never turns off the last one', () => {
    const integrations = [
      { id: 'shopify', name: 'Shopify', selectable: true },
      { id: 'notion', name: 'Notion', selectable: true },
    ]
    const onChange = vi.fn()

    const { result } = renderHook(() => useSourceChoices({ integrations, value: [SHOPIFY], onChange }))

    expect(result.current.isPicked(NOTION)).toBe(false)

    result.current.handleToggle(SHOPIFY)
    result.current.handleToggle(NOTION)

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('offers nothing while the sources load', () => {
    const { result } = renderHook(() => useSourceChoices({ integrations: null, value: [], onChange: vi.fn() }))

    expect(result.current.options).toEqual([])
  })
})

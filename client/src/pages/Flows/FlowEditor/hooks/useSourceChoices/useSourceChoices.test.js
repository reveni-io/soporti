import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useSourceChoices } from './useSourceChoices.js'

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
      { value: 'integration:shopify', name: 'Shopify' },
      { value: 'integration:notion', name: 'Notion' },
    ])
    expect(result.current.isPicked('integration:notion')).toBe(true)

    result.current.toggle('integration:notion')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(['integration:shopify'])
  })

  it('stores every source as none picked, and never turns off the last one', () => {
    const integrations = [
      { id: 'shopify', name: 'Shopify', selectable: true },
      { id: 'notion', name: 'Notion', selectable: true },
    ]
    const onChange = vi.fn()

    const { result } = renderHook(() => useSourceChoices({ integrations, value: ['integration:shopify'], onChange }))

    expect(result.current.isPicked('integration:notion')).toBe(false)

    result.current.toggle('integration:shopify')
    result.current.toggle('integration:notion')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('offers nothing while the sources load', () => {
    const { result } = renderHook(() => useSourceChoices({ integrations: null, value: [], onChange: vi.fn() }))

    expect(result.current.options).toEqual([])
  })
})

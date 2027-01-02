import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useSubpageLabel } from './useSubpageLabel.js'

describe('useSubpageLabel', () => {
  it('names the page in the breadcrumb, follows the name when it changes and clears it when the page closes', () => {
    const onLabel = vi.fn()

    const { rerender, unmount } = renderHook(({ label }) => useSubpageLabel(label, onLabel), {
      initialProps: { label: null },
    })

    rerender({ label: 'acme/shop#1284' })
    unmount()

    expect(onLabel).toHaveBeenCalledTimes(3)
    expect(onLabel.mock.calls).toEqual([[null], ['acme/shop#1284'], [null]])
  })
})

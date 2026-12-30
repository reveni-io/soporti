import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import Snowfall from './Snowfall.jsx'

describe('Snowfall', () => {
  it('keeps the scenery decorative and the same animation running as the user types', () => {
    const { container, rerender } = render(<Snowfall />)
    const scene = container.firstChild

    expect(scene).toHaveAttribute('aria-hidden', 'true')

    rerender(<Snowfall draftLength={28} />)
    expect(container.firstChild).toBe(scene)
    expect(scene.querySelector('.snowfall__veil').style.getPropertyValue('--draft-width')).toBe('28ch')
  })
})

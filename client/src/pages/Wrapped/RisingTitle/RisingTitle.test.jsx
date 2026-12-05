import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import RisingTitle from './RisingTitle.jsx'

describe('RisingTitle', () => {
  it('reads as one heading while each word rises one step after the other', () => {
    const { container } = render(
      <RisingTitle text="And this is just the beginning." startStep={2} className="closing-card__title" />
    )

    expect(screen.getByRole('heading', { name: 'And this is just the beginning.' })).toHaveClass('closing-card__title')
    const words = [...container.querySelectorAll('.rising-title__word')]
    expect(words).toHaveLength(6)
    expect(words.map(word => word.style.getPropertyValue('--wrapped-step'))).toEqual(['2', '3', '4', '5', '6', '7'])
  })
})

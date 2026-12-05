import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import StoryProgress from './StoryProgress.jsx'

describe('StoryProgress', () => {
  it('fills the cards already seen and times the current one', () => {
    const { container } = render(
      <StoryProgress count={4} index={2} cycle={3} durationMs={8000} isRunning onComplete={vi.fn()} />
    )

    const progress = screen.getByRole('progressbar', { name: 'Wrapped progress' })
    expect(progress).toHaveAttribute('aria-valuetext', 'Card 3 of 4')
    expect(container.querySelectorAll('.story-progress__track--done')).toHaveLength(2)
    const fill = container.querySelector('.story-progress__fill')
    expect(fill.style.animationDuration).toBe('8000ms')
    expect(fill.style.animationPlayState).toBe('running')
  })

  it('holds the timer while paused', () => {
    const { container } = render(
      <StoryProgress count={4} index={0} cycle={1} durationMs={6000} isRunning={false} onComplete={vi.fn()} />
    )

    expect(container.querySelector('.story-progress__fill').style.animationPlayState).toBe('paused')
  })

  it('moves on when the current card runs out of time', () => {
    const onComplete = vi.fn()
    const { container } = render(
      <StoryProgress count={4} index={1} cycle={2} durationMs={6000} isRunning onComplete={onComplete} />
    )

    fireEvent.animationEnd(container.querySelector('.story-progress__fill'))

    expect(onComplete).toHaveBeenCalledTimes(1)
  })
})

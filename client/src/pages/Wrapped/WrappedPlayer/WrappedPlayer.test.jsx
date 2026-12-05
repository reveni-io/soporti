import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

const music = { start: vi.fn(), stop: vi.fn(), setMuted: vi.fn() }

vi.mock('../wrapped-music.js', () => ({ createWrappedMusic: () => music }))

const { default: WrappedPlayer } = await import('./WrappedPlayer.jsx')

function currentFill(container) {
  return container.querySelector('.story-progress__fill')
}

function currentSlide(container) {
  return container.querySelector('.wrapped-player__slide:not(.wrapped-player__slide--leaving)')
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

describe('WrappedPlayer', () => {
  it('waits behind a start screen, then plays the first card with music and remembers it was seen', async () => {
    const { container } = render(
      <MemoryRouter>
        <WrappedPlayer wrapped={wrappedFixture} />
      </MemoryRouter>
    )

    expect(screen.getByText('Your four months with Soporti, in 11 cards.')).toBeInTheDocument()
    expect(currentFill(container).style.animationPlayState).toBe('paused')
    expect(screen.getByRole('button', { name: 'Next card' })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Play my Wrapped' }))

    expect(screen.queryByRole('button', { name: 'Play my Wrapped' })).toBeNull()
    expect(screen.getByRole('region', { name: 'Soporti Wrapped' })).toBeInTheDocument()
    expect(currentFill(container).style.animationPlayState).toBe('running')
    expect(music.start).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('soporti_wrapped_seen')).toBe('2031')
  })

  it('moves between cards with the arrows and the keyboard', async () => {
    render(
      <MemoryRouter>
        <WrappedPlayer wrapped={wrappedFixture} />
      </MemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'Play my Wrapped' }))

    await userEvent.click(screen.getByRole('button', { name: 'Next card' }))
    expect(screen.getByRole('region', { name: 'The agent ran' })).toBeInTheDocument()
    expect(screen.getByText('02 / 11')).toBeInTheDocument()

    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('region', { name: 'Runs per week' })).toBeInTheDocument()

    await userEvent.keyboard('{ArrowLeft}')
    expect(screen.getByRole('region', { name: 'The agent ran' })).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', 'Card 2 of 11')
  })

  it('ignores the arrow keys until the wrapped starts', async () => {
    render(
      <MemoryRouter>
        <WrappedPlayer wrapped={wrappedFixture} />
      </MemoryRouter>
    )

    await userEvent.keyboard('{ArrowRight}')

    expect(screen.getByRole('button', { name: 'Play my Wrapped' })).toBeInTheDocument()
    expect(screen.getByText('01 / 11')).toBeInTheDocument()
  })

  it('moves on by itself when the card runs out of time', async () => {
    const { container } = render(
      <MemoryRouter>
        <WrappedPlayer wrapped={wrappedFixture} />
      </MemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'Play my Wrapped' }))

    fireEvent.animationEnd(currentFill(container))

    expect(screen.getByRole('region', { name: 'The agent ran' })).toBeInTheDocument()
    expect(currentFill(container).style.animationDuration).toBe('7500ms')
  })

  it('keeps the previous card under the new one until the wipe ends', async () => {
    const { container } = render(
      <MemoryRouter>
        <WrappedPlayer wrapped={wrappedFixture} />
      </MemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'Play my Wrapped' }))
    await userEvent.click(screen.getByRole('button', { name: 'Next card' }))

    expect(container.querySelectorAll('.wrapped-player__slide')).toHaveLength(2)
    expect(screen.queryByRole('region', { name: 'Soporti Wrapped' })).toBeNull()

    fireEvent.animationEnd(currentSlide(container).querySelector('.wrapped-card__label'))
    expect(container.querySelectorAll('.wrapped-player__slide')).toHaveLength(2)

    fireEvent.animationEnd(currentSlide(container))
    expect(container.querySelectorAll('.wrapped-player__slide')).toHaveLength(1)
  })

  it('pauses and resumes with the button and the space bar', async () => {
    const { container } = render(
      <MemoryRouter>
        <WrappedPlayer wrapped={wrappedFixture} />
      </MemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'Play my Wrapped' }))

    await userEvent.click(screen.getByRole('button', { name: 'Pause' }))
    expect(currentFill(container).style.animationPlayState).toBe('paused')
    expect(container.querySelector('.wrapped-player')).toHaveClass('wrapped-player--held')

    screen.getByRole('button', { name: 'Play' }).blur()
    await userEvent.keyboard(' ')
    expect(currentFill(container).style.animationPlayState).toBe('running')
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument()
  })

  it('mutes and unmutes the music', async () => {
    render(
      <MemoryRouter>
        <WrappedPlayer wrapped={wrappedFixture} />
      </MemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'Play my Wrapped' }))

    await userEvent.click(screen.getByRole('button', { name: 'Mute the music' }))
    expect(music.setMuted).toHaveBeenLastCalledWith(true)

    await userEvent.click(screen.getByRole('button', { name: 'Turn the music on' }))
    expect(music.setMuted).toHaveBeenLastCalledWith(false)
  })

  it('stays on the closing card when it ends and plays again from the start', async () => {
    const { container } = render(
      <MemoryRouter>
        <WrappedPlayer wrapped={wrappedFixture} />
      </MemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'Play my Wrapped' }))
    for (let card = 1; card < 11; card++) {
      await userEvent.click(screen.getByRole('button', { name: 'Next card' }))
    }

    fireEvent.animationEnd(currentFill(container))

    expect(screen.getByRole('heading', { name: 'And this is just the beginning.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next card' })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Watch again' }))

    expect(screen.getByRole('region', { name: 'Soporti Wrapped' })).toBeInTheDocument()
    expect(screen.getByText('01 / 11')).toBeInTheDocument()
  })

  it('goes back to the chat with escape', async () => {
    render(
      <MemoryRouter initialEntries={['/wrapped']}>
        <Routes>
          <Route path="/wrapped" element={<WrappedPlayer wrapped={wrappedFixture} />} />
          <Route path="/chat" element={<p>Chat page</p>} />
        </Routes>
      </MemoryRouter>
    )

    await userEvent.keyboard('{Escape}')

    expect(screen.getByText('Chat page')).toBeInTheDocument()
  })
})

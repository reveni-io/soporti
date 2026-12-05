import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import ClosingCard from './ClosingCard.jsx'
import { wrappedFixture } from '../__fixtures__/wrapped.js'

afterEach(() => {
  delete navigator.share
})

describe('ClosingCard', () => {
  it('thanks everyone who used it and names where the data comes from', () => {
    render(
      <MemoryRouter>
        <ClosingCard wrapped={wrappedFixture} tone="orange" onReplay={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'And this is just the beginning.' })).toBeInTheDocument()
    expect(
      screen.getByText('Thanks to the 18 people who asked, reviewed and kept pushing it further.')
    ).toBeInTheDocument()
    expect(screen.getByText('Data: Soporti database · 3 Mar – 27 Jun 2031')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ask Soporti' })).toHaveAttribute('href', '/chat')
  })

  it('plays the wrapped again from the first card', async () => {
    const onReplay = vi.fn()
    render(
      <MemoryRouter>
        <ClosingCard wrapped={wrappedFixture} tone="orange" onReplay={onReplay} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Watch again' }))

    expect(onReplay).toHaveBeenCalledTimes(1)
  })

  it('copies the link when the browser cannot open a share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(
      <MemoryRouter>
        <ClosingCard wrapped={wrappedFixture} tone="orange" onReplay={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Share Soporti Wrapped' }))

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/wrapped`)
    expect(await screen.findByRole('button', { name: 'Link copied' })).toBeInTheDocument()
  })
})

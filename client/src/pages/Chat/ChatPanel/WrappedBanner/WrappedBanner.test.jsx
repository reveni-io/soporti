import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import WrappedBanner from './WrappedBanner.jsx'

describe('WrappedBanner', () => {
  it('invites to play the wrapped', () => {
    render(<WrappedBanner year={2031} onDismiss={vi.fn()} />, { wrapper: MemoryRouter })

    expect(screen.getByRole('heading', { name: 'The year in Soporti. Here’s your part.' })).toBeInTheDocument()
    expect(screen.getByText('Soporti Wrapped · 2031')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Play my Wrapped' })).toHaveAttribute('href', '/wrapped')
  })

  it('can be put off for later', async () => {
    const onDismiss = vi.fn()
    render(<WrappedBanner year={2031} onDismiss={onDismiss} />, { wrapper: MemoryRouter })

    await userEvent.click(screen.getByRole('button', { name: 'Later' }))

    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})

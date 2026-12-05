import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Wrapped from './Wrapped.jsx'
import { wrappedFixture } from './__fixtures__/wrapped.js'

const logout = vi.fn()

vi.mock('../../hooks/useAuth/useAuth.js', () => ({
  useAuth: () => ({ token: 'tok', logout }),
}))

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Wrapped', () => {
  it('loads the wrapped of the signed-in person and opens the player', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ wrapped: wrappedFixture }))

    render(
      <MemoryRouter>
        <Wrapped />
      </MemoryRouter>
    )

    expect(screen.getByText('Loading your Wrapped…')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Play my Wrapped' })).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe('/api/wrapped')
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('shows the error with a way back to the chat', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Could not load your Wrapped.' }, 500))

    render(
      <MemoryRouter>
        <Wrapped />
      </MemoryRouter>
    )

    expect(await screen.findByText('Could not load your Wrapped.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to chat' })).toHaveAttribute('href', '/chat')
  })

  it('logs out when the session expired', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized.' }, 401))

    render(
      <MemoryRouter>
        <Wrapped />
      </MemoryRouter>
    )

    await vi.waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import Videos from './Videos.jsx'

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const logout = vi.fn()

vi.mock('../../hooks/useAuth/useAuth.js', () => ({
  useAuth: () => ({ token: 'tok', logout }),
}))

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const response = routes[`${options.method ?? 'GET'} ${url}`]
    return Promise.resolve(response ?? respond({}, 404))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Videos', () => {
  it('lists the videos in progress with their format and status', async () => {
    const video = {
      id: VIDEO_ID,
      title: 'Email templates',
      status: 'running',
      progress: 40,
      etaSeconds: 90,
      format: '9:16',
      durationSeconds: 30,
      repos: ['acme/shop'],
      parentVideoId: null,
      previewVersion: 1,
      thumbnailVersion: null,
      startedAt: '2026-10-30T10:00:00.000Z',
      updatedAt: '2026-10-30T10:00:00.000Z',
    }
    mockApi({ 'GET /api/videos': respond({ videos: [video] }) })

    render(
      <MemoryRouter>
        <Videos />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Videos' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to chat' })).toHaveAttribute('href', '/chat')
    expect(await screen.findByRole('heading', { name: 'Email templates' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'In progress' })).toBeInTheDocument()
    expect(screen.getByText('Tall, 30 s')).toBeInTheDocument()
    expect(screen.getByText('Making, about 2 min left')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /email templates/i })).toHaveAttribute('href', `/videos/${VIDEO_ID}`)
  })

  it('finds a video by its title or its repo', async () => {
    const user = userEvent.setup()
    mockApi({
      'GET /api/videos': respond({
        videos: [
          {
            id: 'a',
            title: 'Email templates',
            status: 'ready',
            progress: null,
            etaSeconds: null,
            format: '9:16',
            durationSeconds: 30,
            repos: ['acme/mail'],
            parentVideoId: null,
            previewVersion: 1,
            thumbnailVersion: null,
            startedAt: '2026-10-30T10:00:00.000Z',
            updatedAt: '2026-10-30T10:00:00.000Z',
          },
          {
            id: 'b',
            title: 'Monthly report',
            status: 'ready',
            progress: null,
            etaSeconds: null,
            format: '9:16',
            durationSeconds: 30,
            repos: ['acme/reports'],
            parentVideoId: null,
            previewVersion: 1,
            thumbnailVersion: null,
            startedAt: '2026-10-30T10:00:00.000Z',
            updatedAt: '2026-10-30T10:00:00.000Z',
          },
        ],
      }),
    })

    render(
      <MemoryRouter>
        <Videos />
      </MemoryRouter>
    )
    await screen.findByRole('heading', { name: 'Monthly report' })

    await user.type(screen.getByRole('searchbox', { name: 'Search videos' }), 'acme/rep')
    expect(screen.getByRole('heading', { name: 'Monthly report' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Email templates' })).toBeNull()

    await user.clear(screen.getByRole('searchbox', { name: 'Search videos' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search videos' }), 'email')
    expect(screen.getByRole('heading', { name: 'Email templates' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Monthly report' })).toBeNull()

    await user.type(screen.getByRole('searchbox', { name: 'Search videos' }), ' drafts')
    expect(screen.getByText('No videos match “email drafts”.')).toBeInTheDocument()
  })

  it('shows the empty state when there are no videos', async () => {
    mockApi({ 'GET /api/videos': respond({ videos: [] }) })

    render(
      <MemoryRouter>
        <Videos />
      </MemoryRouter>
    )

    expect(await screen.findByText(/no videos yet/i)).toBeInTheDocument()
  })

  it('shows the error when the list cannot be loaded', async () => {
    mockApi({ 'GET /api/videos': respond({ error: 'Videos are unavailable.' }, 500) })

    render(
      <MemoryRouter>
        <Videos />
      </MemoryRouter>
    )

    expect(await screen.findByText('Videos are unavailable.')).toBeInTheDocument()
  })

  it('logs out when the session expired', async () => {
    mockApi({ 'GET /api/videos': respond({}, 401) })

    render(
      <MemoryRouter>
        <Videos />
      </MemoryRouter>
    )

    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
  })

  it('links to the page of a new video', async () => {
    const user = userEvent.setup()
    mockApi({ 'GET /api/videos': respond({ videos: [] }) })

    render(
      <MemoryRouter initialEntries={['/videos']}>
        <Routes>
          <Route path="/videos" element={<Videos />} />
          <Route path="/videos/new" element={<p>New video page</p>} />
        </Routes>
      </MemoryRouter>
    )
    await user.click(screen.getByRole('link', { name: 'New video' }))

    expect(screen.getByText('New video page')).toBeInTheDocument()
  })
})

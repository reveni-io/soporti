import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import SavedBrief from './SavedBrief.jsx'

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const VIDEO = {
  id: VIDEO_ID,
  title: 'Shared reports',
  status: 'storyboard',
  stage: 'storyboard',
  brief: {
    idea: 'How a customer shares a report',
    repos: ['acme/shop'],
    path: null,
    audience: 'customers',
    language: 'en',
    format: '16:9',
    durationSeconds: 30,
    pace: 'relaxed',
    attachments: [],
    voiceover: false,
  },
  storyboard: null,
  versions: [],
}
const logout = vi.fn()

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(videoResponse) {
  global.fetch = vi.fn().mockImplementation(url => {
    if (url === `/api/videos/${VIDEO_ID}`) return Promise.resolve(videoResponse)
    if (url === '/api/repos') return Promise.resolve(respond({ repos: [] }))

    return Promise.resolve(respond({}, 404))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('SavedBrief', () => {
  it('loads the video and opens its brief', async () => {
    mockApi(respond({ video: VIDEO }))

    render(
      <MemoryRouter>
        <SavedBrief videoId={VIDEO_ID} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    expect(screen.getByText('Loading the brief…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Shared reports' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'What do you want to show?' })).toHaveValue(VIDEO.brief.idea)
    expect(global.fetch.mock.calls.filter(([url]) => url === `/api/videos/${VIDEO_ID}`)).toHaveLength(1)
  })

  it('shows the error with a way back when the video cannot be loaded', async () => {
    mockApi(respond({ error: 'Video not found.' }, 404))
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={[`/videos/${VIDEO_ID}/brief`]}>
        <Routes>
          <Route path="/videos/:id/brief" element={<SavedBrief videoId={VIDEO_ID} token="tok" onLogout={logout} />} />
          <Route path="/videos" element={<p>Videos page</p>} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Video not found.')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Back to videos' }))

    expect(screen.getByText('Videos page')).toBeInTheDocument()
  })

  it('logs out when the session expired', async () => {
    mockApi(respond({ error: 'Unauthorized' }, 401))

    render(
      <MemoryRouter>
        <SavedBrief videoId={VIDEO_ID} token="tok" onLogout={logout} />
      </MemoryRouter>
    )

    await vi.waitFor(() => expect(logout).toHaveBeenCalledTimes(1))
    expect(logout).toHaveBeenCalledWith()
    expect(screen.queryByText('Unauthorized')).toBeNull()
  })
})

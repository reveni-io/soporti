import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import VideoCard from './VideoCard.jsx'

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const NOW = new Date('2026-12-30T12:00:00Z')

beforeEach(() => {
  vi.restoreAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['jpeg']) })
  URL.createObjectURL = vi.fn(() => 'blob:thumbnail')
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('VideoCard', () => {
  it('links to the studio and shows the title, the status, the format and when the storyboard was edited', () => {
    const video = {
      id: VIDEO_ID,
      title: 'Launch video',
      status: 'storyboard',
      progress: null,
      etaSeconds: null,
      format: '16:9',
      durationSeconds: 30,
      repos: ['acme/shop'],
      parentVideoId: null,
      previewVersion: null,
      thumbnailVersion: null,
      startedAt: null,
      updatedAt: '2026-12-30T11:00:00.000Z',
    }

    render(
      <MemoryRouter>
        <ul>
          <VideoCard video={video} alsoFormats={[]} token="tok" onLogout={vi.fn()} />
        </ul>
      </MemoryRouter>
    )

    expect(screen.getByRole('link')).toHaveAttribute('href', `/videos/${VIDEO_ID}`)
    expect(screen.getByRole('heading', { name: 'Launch video' })).toBeInTheDocument()
    expect(screen.getByText('Storyboard to check')).toBeInTheDocument()
    expect(screen.getByText('Wide, 30 s')).toBeInTheDocument()
    expect(screen.getByText('Edited 1 h ago')).toHaveAttribute('datetime', '2026-12-30T11:00:00.000Z')
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('shows the time left, the progress and the start of a video being made', () => {
    const video = {
      id: VIDEO_ID,
      title: 'Launch video',
      status: 'running',
      progress: 58,
      etaSeconds: 120,
      format: '9:16',
      durationSeconds: 20,
      repos: ['acme/shop'],
      parentVideoId: null,
      previewVersion: null,
      thumbnailVersion: null,
      startedAt: '2026-12-30T11:57:00.000Z',
      updatedAt: '2026-12-30T09:00:00.000Z',
    }

    render(
      <MemoryRouter>
        <ul>
          <VideoCard video={video} alsoFormats={[]} token="tok" onLogout={vi.fn()} />
        </ul>
      </MemoryRouter>
    )

    expect(screen.getByText('Making, about 2 min left')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Progress of Launch video' })).toHaveAttribute('aria-valuenow', '58')
    expect(screen.getByText('Tall, 20 s')).toBeInTheDocument()
    expect(screen.getByText('Started 3 min ago')).toBeInTheDocument()
  })

  it('shows a bar without a value while neither the time left nor the progress is known', () => {
    const video = {
      id: VIDEO_ID,
      title: 'Launch video',
      status: 'running',
      progress: null,
      etaSeconds: null,
      format: '16:9',
      durationSeconds: 30,
      repos: ['acme/shop'],
      parentVideoId: null,
      previewVersion: null,
      thumbnailVersion: null,
      startedAt: '2026-12-30T11:59:30.000Z',
      updatedAt: '2026-12-30T09:00:00.000Z',
    }

    render(
      <MemoryRouter>
        <ul>
          <VideoCard video={video} alsoFormats={[]} token="tok" onLogout={vi.fn()} />
        </ul>
      </MemoryRouter>
    )

    expect(screen.getByText('Making')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Progress of Launch video' })).not.toHaveAttribute('aria-valuenow')
    expect(screen.getByText('Started just now')).toBeInTheDocument()
  })

  it('shows the day of a ready video and the other formats of its variants', () => {
    const video = {
      id: VIDEO_ID,
      title: 'Launch video',
      status: 'ready',
      progress: null,
      etaSeconds: null,
      format: '16:9',
      durationSeconds: 45,
      repos: ['acme/shop'],
      parentVideoId: null,
      previewVersion: 1,
      thumbnailVersion: null,
      startedAt: null,
      updatedAt: new Date(2026, 11, 22, 12).toISOString(),
    }

    render(
      <MemoryRouter>
        <ul>
          <VideoCard video={video} alsoFormats={['1:1', '9:16']} token="tok" onLogout={vi.fn()} />
        </ul>
      </MemoryRouter>
    )

    expect(screen.getByText('Ready')).toBeInTheDocument()
    expect(screen.getByText('Wide, 45 s, also square and tall')).toBeInTheDocument()
    expect(screen.getByText('22 December')).toBeInTheDocument()
  })

  it('shows the thumbnail of the newest version that has one', async () => {
    const video = {
      id: VIDEO_ID,
      title: 'Launch video',
      status: 'ready',
      progress: null,
      etaSeconds: null,
      format: '16:9',
      durationSeconds: 30,
      repos: ['acme/shop'],
      parentVideoId: null,
      previewVersion: 1,
      thumbnailVersion: 2,
      startedAt: null,
      updatedAt: '2026-12-30T09:00:00.000Z',
    }

    const { container } = render(
      <MemoryRouter>
        <ul>
          <VideoCard video={video} alsoFormats={[]} token="tok" onLogout={vi.fn()} />
        </ul>
      </MemoryRouter>
    )

    await vi.waitFor(() =>
      expect(container.querySelector('.video-card__image')).toHaveAttribute('src', 'blob:thumbnail')
    )
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe(`/api/videos/${VIDEO_ID}/versions/2/thumbnail`)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
  })
})

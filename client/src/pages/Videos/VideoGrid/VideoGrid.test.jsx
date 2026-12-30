import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import VideoGrid from './VideoGrid.jsx'

describe('VideoGrid', () => {
  it('shows the loading state', () => {
    render(<VideoGrid videos={[]} query="" loading={true} error={null} />)

    expect(screen.getByText('Loading your videos…')).toBeInTheDocument()
  })

  it('shows the error', () => {
    render(<VideoGrid videos={[]} query="" loading={false} error="Failed to load your videos" />)

    expect(screen.getByText('Failed to load your videos')).toBeInTheDocument()
  })

  it('shows the empty state', () => {
    render(<VideoGrid videos={[]} query="" loading={false} error={null} />)

    expect(screen.getByText(/no videos yet/i)).toBeInTheDocument()
  })

  it('shows what is in progress apart from what is ready to watch', () => {
    const videos = [
      {
        id: 'a',
        title: 'Monthly report',
        status: 'ready',
        progress: null,
        etaSeconds: null,
        format: '16:9',
        durationSeconds: 20,
        repos: ['acme/shop'],
        parentVideoId: null,
        previewVersion: 1,
        thumbnailVersion: null,
        startedAt: null,
        updatedAt: '2026-10-01T12:00:00.000Z',
      },
      {
        id: 'b',
        title: 'Dark mode',
        status: 'running',
        progress: null,
        etaSeconds: null,
        format: '16:9',
        durationSeconds: 20,
        repos: ['acme/web'],
        parentVideoId: null,
        previewVersion: null,
        thumbnailVersion: null,
        startedAt: null,
        updatedAt: '2026-10-01T12:00:00.000Z',
      },
      {
        id: 'c',
        title: 'Old attempt',
        status: 'failed',
        progress: null,
        etaSeconds: null,
        format: '16:9',
        durationSeconds: 20,
        repos: ['acme/shop'],
        parentVideoId: null,
        previewVersion: null,
        thumbnailVersion: null,
        startedAt: null,
        updatedAt: '2026-10-01T12:00:00.000Z',
      },
      {
        id: 'd',
        title: 'Team invitations',
        status: 'failed',
        progress: null,
        etaSeconds: null,
        format: '16:9',
        durationSeconds: 20,
        repos: ['acme/shop'],
        parentVideoId: null,
        previewVersion: 2,
        thumbnailVersion: null,
        startedAt: null,
        updatedAt: '2026-10-01T12:00:00.000Z',
      },
    ]

    render(
      <MemoryRouter>
        <VideoGrid videos={videos} query="" loading={false} error={null} />
      </MemoryRouter>
    )

    const [inProgress, ready] = screen.getAllByRole('region')
    expect(within(inProgress).getByRole('heading', { level: 2, name: 'In progress' })).toBeInTheDocument()
    expect(
      within(inProgress)
        .getAllByRole('heading', { level: 3 })
        .map(heading => heading.textContent)
    ).toEqual(['Dark mode', 'Old attempt'])
    expect(within(ready).getByRole('heading', { level: 2, name: 'Ready to watch' })).toBeInTheDocument()
    expect(
      within(ready)
        .getAllByRole('heading', { level: 3 })
        .map(heading => heading.textContent)
    ).toEqual(['Monthly report', 'Team invitations'])
  })

  it('leaves out a group with no video', () => {
    const videos = [
      {
        id: 'a',
        title: 'Monthly report',
        status: 'ready',
        progress: null,
        etaSeconds: null,
        format: '16:9',
        durationSeconds: 20,
        repos: ['acme/shop'],
        parentVideoId: null,
        previewVersion: 1,
        thumbnailVersion: null,
        startedAt: null,
        updatedAt: '2026-10-01T12:00:00.000Z',
      },
    ]

    render(
      <MemoryRouter>
        <VideoGrid videos={videos} query="" loading={false} error={null} />
      </MemoryRouter>
    )

    expect(screen.getAllByRole('region')).toHaveLength(1)
    expect(screen.queryByRole('heading', { name: 'In progress' })).toBeNull()
  })

  it('shows only the videos that match the search', () => {
    const videos = [
      {
        id: 'a',
        title: 'Monthly report',
        status: 'ready',
        progress: null,
        etaSeconds: null,
        format: '16:9',
        durationSeconds: 20,
        repos: ['acme/shop'],
        parentVideoId: null,
        previewVersion: 1,
        thumbnailVersion: null,
        startedAt: null,
        updatedAt: '2026-10-01T12:00:00.000Z',
      },
      {
        id: 'b',
        title: 'Dark mode',
        status: 'running',
        progress: null,
        etaSeconds: null,
        format: '16:9',
        durationSeconds: 20,
        repos: ['acme/web'],
        parentVideoId: null,
        previewVersion: null,
        thumbnailVersion: null,
        startedAt: null,
        updatedAt: '2026-10-01T12:00:00.000Z',
      },
    ]

    render(
      <MemoryRouter>
        <VideoGrid videos={videos} query="acme/web" loading={false} error={null} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'In progress' })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Dark mode' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Ready to watch' })).toBeNull()
  })

  it('says so when no video matches the search', () => {
    const videos = [
      {
        id: 'a',
        title: 'Monthly report',
        status: 'ready',
        progress: null,
        etaSeconds: null,
        format: '16:9',
        durationSeconds: 20,
        repos: ['acme/shop'],
        parentVideoId: null,
        previewVersion: 1,
        thumbnailVersion: null,
        startedAt: null,
        updatedAt: '2026-10-01T12:00:00.000Z',
      },
    ]

    render(<VideoGrid videos={videos} query=" invoices " loading={false} error={null} />)

    expect(screen.getByText('No videos match “invoices”.')).toBeInTheDocument()
    expect(screen.queryByRole('region')).toBeNull()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import GenerationView from './GenerationView.jsx'
import { readyVersionFixture, storyboardVideoFixture } from '../../__fixtures__/video.js'

const VIDEO = { ...storyboardVideoFixture, status: 'running', stage: 'production' }

beforeEach(() => {
  vi.restoreAllMocks()
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ html: '<!doctype html>' }) })
})

describe('GenerationView', () => {
  it('names the step, the time left and the progress of the version being made', () => {
    const version = {
      ...readyVersionFixture,
      status: 'running',
      phase: 'composing',
      step: 'Checking the scenes',
      progress: 48,
      etaSeconds: 130,
      previewReady: false,
    }

    render(<GenerationView video={VIDEO} version={version} token="tok" onLogout={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Checking the scenes' })).toBeInTheDocument()
    expect(screen.getByText('You can leave this page. Soporti tells you when the video is ready.')).toBeInTheDocument()
    expect(screen.getByText('About 2 min left')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Video progress' })).toHaveAttribute('aria-valuenow', '48')
    expect(screen.getByRole('list', { name: 'Generation steps' })).toBeInTheDocument()
  })

  it('names the version before the first step, with no time left or progress yet', () => {
    const version = { ...readyVersionFixture, version: 3, status: 'running', phase: 'preparing', previewReady: false }

    render(<GenerationView video={VIDEO} version={version} token="tok" onLogout={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Making version 3' })).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(screen.queryByText(/left$/)).toBeNull()
  })

  it('shows the voice as the first step while it is read aloud', () => {
    const voiced = { ...VIDEO, brief: { ...VIDEO.brief, voiceover: true } }
    const version = { ...readyVersionFixture, status: 'running', phase: 'voice', step: 'Reading the script aloud' }

    render(<GenerationView video={voiced} version={version} token="tok" onLogout={vi.fn()} />)

    expect(screen.getByRole('list', { name: 'Generation steps' }).firstChild).toHaveTextContent('Voice and music')
    expect(screen.getByText('Voice and music')).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('heading', { name: 'Reading the script aloud' })).toBeInTheDocument()
  })

  it('keeps the voice step done once a version has its voiceover', () => {
    const voiced = { ...VIDEO, brief: { ...VIDEO.brief, voiceover: true } }
    const version = { ...readyVersionFixture, status: 'running', phase: 'composing', hasVoiceover: true }

    render(<GenerationView video={voiced} version={version} token="tok" onLogout={vi.fn()} />)

    expect(screen.getByText('Voice and music')).toHaveClass('phase-stepper__step--done')
    expect(screen.getByText('Composing')).toHaveAttribute('aria-current', 'step')
  })

  it('leaves the voice step out when no voice could read the script', () => {
    const voiced = { ...VIDEO, brief: { ...VIDEO.brief, voiceover: true } }
    const version = { ...readyVersionFixture, status: 'running', phase: 'composing', hasVoiceover: false }

    render(<GenerationView video={voiced} version={version} token="tok" onLogout={vi.fn()} />)

    expect(screen.queryByText('Voice and music')).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Generation steps' }).firstChild).toHaveTextContent('Preparing')
  })

  it('lists the frames and the notes of the version being made', () => {
    const version = {
      ...readyVersionFixture,
      status: 'running',
      phase: 'composing',
      previewReady: false,
      frames: [{ id: 7, times: [0, 1], createdAt: '2026-05-01T10:00:00Z' }],
      events: [{ at: '2026-05-01T10:00:00Z', text: 'Wrote scenes.js.' }],
    }

    render(<GenerationView video={VIDEO} version={version} token="tok" onLogout={vi.fn()} />)

    expect(screen.getByRole('region', { name: 'Contact sheets' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Notes' })).toHaveTextContent('Wrote scenes.js.')
  })
})

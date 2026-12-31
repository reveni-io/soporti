import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import StudioPanel from './StudioPanel.jsx'
import { storyboardVideoFixture } from '../__fixtures__/video.js'
import { toEditableScenes } from '../storyboard-edits.js'
import { STORYBOARD_SAVE_STATUS } from '../../../constants.js'

function editor(isEditable) {
  const scenes = toEditableScenes(storyboardVideoFixture.storyboard)

  return { scenes, isEditable, status: STORYBOARD_SAVE_STATUS.IDLE, error: null, edit: vi.fn(), flush: vi.fn() }
}

describe('StudioPanel', () => {
  it('shows a skeleton while the first storyboard is drafted', () => {
    const video = { ...storyboardVideoFixture, status: 'drafting', stage: 'drafting', storyboard: null }

    render(<StudioPanel video={video} token="tok" onLogout={vi.fn()} busy={false} actions={{ generate: vi.fn() }} />)

    expect(screen.getByRole('status')).toHaveTextContent('Reading the repos and drafting scenes…')
  })

  it('shows the storyboard ready to generate', () => {
    render(
      <StudioPanel
        video={storyboardVideoFixture}
        step="storyboard"
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={{}}
        editor={editor(true)}
        onGenerate={vi.fn()}
      />
    )

    expect(screen.getByRole('heading', { name: 'Check every scene first' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Generate video' })).toBeEnabled()
  })

  it('keeps the previous storyboard visible but locked while it is revised', () => {
    const video = { ...storyboardVideoFixture, status: 'drafting', stage: 'drafting' }

    render(
      <StudioPanel
        video={video}
        step="storyboard"
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={{}}
        editor={editor(false)}
        onGenerate={vi.fn()}
      />
    )

    expect(screen.getByRole('heading', { name: '1. Hook' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate video' })).toBeNull()
  })

  it('locks Generate while another action runs', () => {
    render(
      <StudioPanel
        video={storyboardVideoFixture}
        step="storyboard"
        token="tok"
        onLogout={vi.fn()}
        busy={true}
        actions={{}}
        editor={editor(true)}
        onGenerate={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: 'Generate video' })).toBeDisabled()
  })

  it('explains what to do when drafting failed before any storyboard', () => {
    const video = { ...storyboardVideoFixture, storyboard: null, storyboardError: 'The agent failed.' }

    render(<StudioPanel video={video} token="tok" onLogout={vi.fn()} busy={false} actions={{ generate: vi.fn() }} />)

    expect(screen.getByText(/no storyboard yet/i)).toBeInTheDocument()
  })

  it('shows the latest version in production', () => {
    const video = {
      ...storyboardVideoFixture,
      status: 'running',
      stage: 'production',
      versions: [{ version: 1, status: 'queued', phase: null, progress: null }],
      queuePosition: 2,
    }

    render(
      <StudioPanel
        video={video}
        selection={{ version: video.versions[0], select: vi.fn() }}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={{ generate: vi.fn() }}
      />
    )

    expect(screen.getByText('Another video is being generated. Yours starts in about 30 min.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate video' })).toBeNull()
  })

  it('shows the storyboard of a video in production when that step is open', () => {
    const video = {
      ...storyboardVideoFixture,
      status: 'running',
      stage: 'production',
      versions: [{ version: 1, status: 'queued', phase: null, progress: null }],
      queuePosition: 2,
    }

    render(
      <StudioPanel
        video={video}
        step="storyboard"
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={{}}
        editor={editor(false)}
        onGenerate={vi.fn()}
      />
    )

    expect(screen.getByText(/can no longer be changed here/)).toBeInTheDocument()
    expect(screen.queryByText('Another video is being generated. Yours starts in about 30 min.')).toBeNull()
  })
})

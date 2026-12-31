import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ExportActions from './ExportActions.jsx'
import { readyVersionFixture, storyboardVideoFixture } from '../__fixtures__/video.js'

const VIDEO = { ...storyboardVideoFixture, status: 'ready', stage: 'production' }

function idleActions() {
  return { exportVersion: vi.fn(), cancelExport: vi.fn(), share: vi.fn() }
}

beforeEach(() => {
  vi.restoreAllMocks()
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['mp4']) })
  URL.createObjectURL = vi.fn(() => 'blob:video')
  URL.revokeObjectURL = vi.fn()
})

describe('ExportActions', () => {
  it('exports the MP4 of a version that has none', async () => {
    const user = userEvent.setup()
    const actions = idleActions()
    const version = { ...readyVersionFixture, version: 2, hasVideo: false }

    render(
      <ExportActions video={VIDEO} version={version} token="tok" onLogout={vi.fn()} busy={false} actions={actions} />
    )

    await user.click(screen.getByRole('button', { name: 'Export MP4' }))

    expect(actions.exportVersion).toHaveBeenCalledTimes(1)
    expect(actions.exportVersion).toHaveBeenCalledWith(2, { subtitles: false })
    expect(screen.queryByRole('checkbox', { name: 'Burn in subtitles' })).toBeNull()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('burns the subtitles into the MP4 when the box next to it is ticked', async () => {
    const user = userEvent.setup()
    const actions = idleActions()
    const version = { ...readyVersionFixture, version: 2, hasVideo: false, hasSubtitles: true }

    render(
      <ExportActions video={VIDEO} version={version} token="tok" onLogout={vi.fn()} busy={false} actions={actions} />
    )

    const toggle = screen.getByRole('checkbox', { name: 'Burn in subtitles' })

    expect(toggle).not.toBeChecked()

    await user.click(toggle)
    await user.click(screen.getByRole('button', { name: 'Export MP4' }))

    expect(actions.exportVersion).toHaveBeenCalledTimes(1)
    expect(actions.exportVersion).toHaveBeenCalledWith(2, { subtitles: true })
  })

  it('starts with the box off for a version without an MP4, even after an export with subtitles failed', () => {
    const version = {
      ...readyVersionFixture,
      version: 2,
      hasVideo: false,
      hasSubtitles: true,
      export: { status: 'failed', progress: null, etaSeconds: null, error: 'The render failed.', subtitles: true },
    }

    render(
      <ExportActions
        video={VIDEO}
        version={version}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
      />
    )

    expect(screen.getByRole('checkbox', { name: 'Burn in subtitles' })).not.toBeChecked()
  })

  it('offers to export again when the box no longer matches the MP4 it has', async () => {
    const user = userEvent.setup()
    const actions = idleActions()
    const version = {
      ...readyVersionFixture,
      version: 2,
      hasVideo: true,
      hasSubtitles: true,
      export: { status: null, progress: null, etaSeconds: null, error: null, subtitles: true },
    }

    render(
      <ExportActions video={VIDEO} version={version} token="tok" onLogout={vi.fn()} busy={false} actions={actions} />
    )

    expect(screen.getByRole('checkbox', { name: 'Burn in subtitles' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Download MP4' })).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Burn in subtitles' }))

    expect(screen.queryByRole('button', { name: 'Download MP4' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Export MP4' }))

    expect(actions.exportVersion).toHaveBeenCalledTimes(1)
    expect(actions.exportVersion).toHaveBeenCalledWith(2, { subtitles: false })
  })

  it('shows the progress and the time left of an export and cancels it', async () => {
    const user = userEvent.setup()
    const actions = idleActions()
    const version = {
      ...readyVersionFixture,
      version: 2,
      hasVideo: false,
      export: { status: 'running', progress: 62, etaSeconds: 150, error: null },
    }

    render(
      <ExportActions video={VIDEO} version={version} token="tok" onLogout={vi.fn()} busy={false} actions={actions} />
    )

    expect(screen.getByText('Exporting version 2')).toBeInTheDocument()
    expect(screen.getByText('About 3 min left')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Export progress' })).toHaveAttribute('aria-valuenow', '62')
    expect(screen.queryByRole('button', { name: 'Export MP4' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(actions.cancelExport).toHaveBeenCalledTimes(1)
    expect(actions.cancelExport).toHaveBeenCalledWith(2)
  })

  it('shows the percentage of a queued export with no time left yet', () => {
    const version = { ...readyVersionFixture, hasVideo: false, export: { status: 'queued', progress: null } }

    render(
      <ExportActions
        video={VIDEO}
        version={version}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
      />
    )

    expect(screen.getByText('Exporting version 1')).toBeInTheDocument()
    expect(screen.getByText('0%')).toBeInTheDocument()
  })

  it('offers to copy a link and download the MP4 once it is exported', async () => {
    const user = userEvent.setup()
    const actions = idleActions()
    const version = { ...readyVersionFixture, version: 2, hasVideo: true }

    render(
      <ExportActions video={VIDEO} version={version} token="tok" onLogout={vi.fn()} busy={false} actions={actions} />
    )

    expect(screen.queryByRole('button', { name: 'Export MP4' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Download MP4' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Copy link' }))

    expect(actions.share).toHaveBeenCalledTimes(1)
    expect(actions.share).toHaveBeenCalledWith(2)
  })

  it('drops the download error when another exported version is picked', async () => {
    const user = userEvent.setup()

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Disk gone.' }) })

    const first = { ...readyVersionFixture, version: 1, hasVideo: true }
    const second = { ...readyVersionFixture, version: 2, hasVideo: true }

    const { rerender } = render(
      <ExportActions
        video={VIDEO}
        version={first}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Download MP4' }))

    expect(await screen.findByText('Disk gone.')).toBeInTheDocument()

    rerender(
      <ExportActions
        video={VIDEO}
        version={second}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
      />
    )

    expect(screen.queryByText('Disk gone.')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download MP4' })).toBeEnabled()
  })
})

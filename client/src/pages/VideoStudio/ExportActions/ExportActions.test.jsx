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
    expect(actions.exportVersion).toHaveBeenCalledWith(2)
    expect(global.fetch).not.toHaveBeenCalled()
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

    expect(screen.getByRole('status')).toHaveTextContent('Exporting version 2About 3 min left')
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

    expect(screen.getByRole('status')).toHaveTextContent('Exporting version 10%')
  })

  it('downloads the MP4 fetched with the token and copies a link once it is exported', async () => {
    const user = userEvent.setup()
    const actions = idleActions()
    const version = { ...readyVersionFixture, version: 2, hasVideo: true }
    render(
      <ExportActions video={VIDEO} version={version} token="tok" onLogout={vi.fn()} busy={false} actions={actions} />
    )

    const download = await screen.findByRole('link', { name: 'Download MP4' })
    expect(download).toHaveAttribute('href', 'blob:video')
    expect(download).toHaveAttribute('download', 'email-templates-v2.mp4')
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe(`/api/videos/${VIDEO.id}/versions/2/video`)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    await user.click(screen.getByRole('button', { name: 'Copy link' }))

    expect(actions.share).toHaveBeenCalledTimes(1)
    expect(actions.share).toHaveBeenCalledWith(2)
  })

  it('keeps the download off and says why when the MP4 cannot be fetched', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Disk gone.' }) })
    const version = { ...readyVersionFixture, hasVideo: true }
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

    expect(await screen.findByText('Disk gone.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download MP4' })).toBeDisabled()
  })
})

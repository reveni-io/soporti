import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ExportedActions from './ExportedActions.jsx'
import { readyVersionFixture, storyboardVideoFixture } from '../../__fixtures__/video.js'

const VIDEO = { ...storyboardVideoFixture, status: 'ready', stage: 'production' }

beforeEach(() => {
  vi.restoreAllMocks()
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['mp4']) })
  URL.createObjectURL = vi.fn(() => 'blob:video')
  URL.revokeObjectURL = vi.fn()
})

describe('ExportedActions', () => {
  it('copies a link and downloads the MP4, fetched with the token only when asked', async () => {
    const user = userEvent.setup()
    const onShare = vi.fn()
    const saved = []

    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function recordClick() {
      saved.push(this.download)
    })

    const version = { ...readyVersionFixture, version: 2, hasVideo: true }

    render(
      <ExportedActions video={VIDEO} version={version} token="tok" onLogout={vi.fn()} busy={false} onShare={onShare} />
    )

    await user.click(screen.getByRole('button', { name: 'Copy link' }))

    expect(onShare).toHaveBeenCalledTimes(1)
    expect(onShare).toHaveBeenCalledWith(2)
    expect(global.fetch).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Download MP4' }))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toBe(`/api/videos/${VIDEO.id}/versions/2/video`)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(saved).toEqual(['email-templates-v2.mp4'])
  })

  it('says why the MP4 could not be downloaded', async () => {
    const user = userEvent.setup()

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'Disk gone.' }) })

    const version = { ...readyVersionFixture, hasVideo: true }

    render(
      <ExportedActions video={VIDEO} version={version} token="tok" onLogout={vi.fn()} busy={false} onShare={vi.fn()} />
    )

    await user.click(screen.getByRole('button', { name: 'Download MP4' }))

    expect(await screen.findByText('Disk gone.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Download MP4' })).toBeEnabled()
  })

  it('keeps Copy link from being pressed twice while the studio is busy', () => {
    const version = { ...readyVersionFixture, hasVideo: true }

    render(<ExportedActions video={VIDEO} version={version} token="tok" onLogout={vi.fn()} busy onShare={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'Copy link' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Download MP4' })).toBeEnabled()
  })
})

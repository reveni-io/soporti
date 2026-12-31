import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import LivePreview from './LivePreview.jsx'
import { VIDEO_PREVIEW_MESSAGES, VIDEO_PREVIEW_SOURCE } from '../../../../constants.js'

const VIDEO_ID = '3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601'
const BUNDLE = '<!doctype html><html><body><div id="stage"></div></body></html>'

const SCENES = [
  { id: 'hook', start: 0, end: 6, title: 'Hook' },
  { id: 'send', start: 6, end: 30, title: 'Send' },
]

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function emptyDraft() {
  return { instants: [], isFull: false, add: vi.fn() }
}

function postFrom(source, data) {
  const event = new Event('message')

  Object.defineProperties(event, { source: { value: source }, data: { value: data } })

  act(() => window.dispatchEvent(event))
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('LivePreview', () => {
  it('runs the preview bundle in a sandbox that only allows scripts', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ html: BUNDLE }))

    render(
      <LivePreview
        token="tok"
        videoId={VIDEO_ID}
        version={2}
        format="9:16"
        durationMs={30_000}
        scenes={[]}
        messages={[]}
        comments={emptyDraft()}
        onLogout={vi.fn()}
      />
    )

    expect(screen.getByText('Loading the live preview…')).toBeInTheDocument()
    const frame = await screen.findByTitle('Live preview of version 2')
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts')
    expect(frame).toHaveAttribute('srcdoc', BUNDLE)
    expect(frame.parentElement).toHaveClass('screen-frame--tall')
    expect(global.fetch.mock.calls[0][0]).toBe(`/api/videos/${VIDEO_ID}/versions/2/preview`)
  })

  it('shows why the preview could not be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'The preview is not ready yet.' }, 409))

    render(
      <LivePreview
        token="tok"
        videoId={VIDEO_ID}
        version={1}
        format="16:9"
        durationMs={30_000}
        scenes={[]}
        messages={[]}
        comments={emptyDraft()}
        onLogout={vi.fn()}
      />
    )

    expect(await screen.findByText('The preview is not ready yet.')).toBeInTheDocument()
    expect(screen.queryByTitle('Live preview of version 1')).toBeNull()
  })

  it('pauses the preview and comments on the second it stops on, with the scene of that second', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ html: BUNDLE }))
    const comments = emptyDraft()
    const user = userEvent.setup()

    render(
      <LivePreview
        token="tok"
        videoId={VIDEO_ID}
        version={2}
        format="16:9"
        durationMs={30_000}
        scenes={SCENES}
        messages={[]}
        comments={comments}
        onLogout={vi.fn()}
      />
    )

    const frame = await screen.findByTitle('Live preview of version 2')
    const postMessage = vi.spyOn(frame.contentWindow, 'postMessage').mockImplementation(() => {})

    postFrom(frame.contentWindow, {
      source: VIDEO_PREVIEW_SOURCE,
      type: VIDEO_PREVIEW_MESSAGES.STATE,
      time: 5.97,
      playing: true,
    })
    await user.click(screen.getByRole('button', { name: 'Comment at 0:05' }))

    expect(postMessage).toHaveBeenCalledTimes(1)
    expect(postMessage).toHaveBeenCalledWith({ source: VIDEO_PREVIEW_SOURCE, type: VIDEO_PREVIEW_MESSAGES.PAUSE }, '*')
    expect(comments.add).not.toHaveBeenCalled()

    postFrom(frame.contentWindow, {
      source: VIDEO_PREVIEW_SOURCE,
      type: VIDEO_PREVIEW_MESSAGES.STATE,
      time: 6.04,
      playing: false,
    })

    await waitFor(() => expect(comments.add).toHaveBeenCalledTimes(1))
    expect(comments.add).toHaveBeenCalledWith({ version: 2, second: 6, scene: { id: 'send', title: 'Send' } })
    expect(screen.getByRole('button', { name: 'Comment at 0:06' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('draws only the instants of the version it plays and seeks the preview to one', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ html: BUNDLE }))
    const comments = {
      instants: [
        { version: 1, second: 3, scene: null },
        { version: 2, second: 9, scene: null },
      ],
      isFull: true,
      add: vi.fn(),
    }
    const user = userEvent.setup()

    render(
      <LivePreview
        token="tok"
        videoId={VIDEO_ID}
        version={2}
        format="16:9"
        durationMs={30_000}
        scenes={[]}
        messages={[{ id: 3, role: 'user', content: '', instants: [{ version: 2, second: 14, scene: null }] }]}
        comments={comments}
        onLogout={vi.fn()}
      />
    )

    const frame = await screen.findByTitle('Live preview of version 2')
    const postMessage = vi.spyOn(frame.contentWindow, 'postMessage').mockImplementation(() => {})

    expect(screen.getByRole('button', { name: 'Comment at 0:00' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Comment in this message at 0:03' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Comment in this message at 0:09' }))
    await user.click(screen.getByRole('button', { name: 'Sent comment at 0:14' }))

    expect(postMessage).toHaveBeenCalledTimes(2)
    expect(postMessage).toHaveBeenNthCalledWith(
      1,
      { source: VIDEO_PREVIEW_SOURCE, type: VIDEO_PREVIEW_MESSAGES.SEEK, time: 9 },
      '*'
    )
    expect(postMessage).toHaveBeenNthCalledWith(
      2,
      { source: VIDEO_PREVIEW_SOURCE, type: VIDEO_PREVIEW_MESSAGES.SEEK, time: 14 },
      '*'
    )
  })
})

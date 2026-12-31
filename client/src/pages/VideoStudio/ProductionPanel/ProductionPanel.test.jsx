import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ProductionPanel from './ProductionPanel.jsx'
import { readyVersionFixture, storyboardVideoFixture } from '../__fixtures__/video.js'

function productionVideo(versions) {
  return { ...storyboardVideoFixture, status: versions[0]?.status, stage: 'production', versions }
}

function idleActions() {
  return { cancel: vi.fn(), retry: vi.fn(), createVariant: vi.fn(), error: null }
}

function emptyDraft() {
  return { instants: [], isFull: false, add: vi.fn() }
}

beforeEach(() => {
  vi.restoreAllMocks()
  global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ html: '<!doctype html>' }) })
})

describe('ProductionPanel', () => {
  it('waits for the first version', () => {
    render(
      <ProductionPanel
        video={productionVideo([])}
        version={null}
        onSelectVersion={vi.fn()}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
        comments={emptyDraft()}
      />
    )

    expect(screen.getByText('Preparing the first version…')).toBeInTheDocument()
  })

  it('explains a cancelled version and retries that version', async () => {
    const user = userEvent.setup()
    const actions = idleActions()
    const cancelled = { ...readyVersionFixture, version: 2, status: 'cancelled', hasVideo: false }
    render(
      <ProductionPanel
        video={productionVideo([cancelled])}
        version={cancelled}
        onSelectVersion={vi.fn()}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={actions}
        comments={emptyDraft()}
      />
    )

    expect(screen.getByText('This version was cancelled.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Make a variant' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(actions.retry).toHaveBeenCalledTimes(1)
    expect(actions.retry).toHaveBeenCalledWith(2)
  })

  it('locks the actions while another one runs', () => {
    const ready = { ...readyVersionFixture, hasVideo: false }

    render(
      <ProductionPanel
        video={productionVideo([ready])}
        version={ready}
        onSelectVersion={vi.fn()}
        token="tok"
        onLogout={vi.fn()}
        busy={true}
        actions={idleActions()}
        comments={emptyDraft()}
      />
    )

    expect(screen.getByRole('button', { name: 'Make a variant' })).toBeDisabled()
  })

  it('plays every ready version live, the exported ones too, and offers a variant', async () => {
    const user = userEvent.setup()
    const ready = { ...readyVersionFixture, version: 2, hasVideo: true }

    render(
      <ProductionPanel
        video={productionVideo([ready])}
        version={ready}
        onSelectVersion={vi.fn()}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
        comments={emptyDraft()}
      />
    )

    expect(await screen.findByTitle('Live preview of version 2')).toBeInTheDocument()
    expect(
      screen.getByText(
        'This is the live preview: click inside it to play with sound. You only need the MP4 to download or share it.'
      )
    ).toBeVisible()
    expect(screen.queryByRole('group', { name: 'Version' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Make a variant' }))

    expect(screen.getByRole('dialog', { name: 'Create a variant' })).toBeInTheDocument()
  })

  it('gives the preview the scenes of the storyboard the version was made from and the instants sent for it', async () => {
    const ready = {
      ...readyVersionFixture,
      version: 2,
      scenes: [
        { id: 'hook', title: 'Hook', start: 0, end: 6 },
        { id: 'send', title: 'Send', start: 6, end: 30 },
      ],
    }
    const message = {
      id: 3,
      role: 'user',
      content: 'Bigger title',
      version: 3,
      attachments: [],
      instants: [
        { version: 2, second: 14, scene: null },
        { version: 1, second: 5, scene: null },
      ],
    }

    render(
      <ProductionPanel
        video={{ ...productionVideo([ready]), messages: [message] }}
        version={ready}
        onSelectVersion={vi.fn()}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
        comments={emptyDraft()}
      />
    )

    const scenes = await screen.findByRole('list', { name: 'Scenes' })

    expect(scenes).toHaveTextContent('HookSend')
    expect(screen.getByRole('button', { name: 'Sent comment at 0:14' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sent comment at 0:05' })).not.toBeInTheDocument()
  })

  it('says why the last MP4 export failed', () => {
    const failed = {
      ...readyVersionFixture,
      hasVideo: false,
      export: { status: 'failed', progress: null, etaSeconds: null, error: 'ffmpeg ran out of memory.' },
    }

    render(
      <ProductionPanel
        video={productionVideo([failed])}
        version={failed}
        onSelectVersion={vi.fn()}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
        comments={emptyDraft()}
      />
    )

    expect(screen.getByText('The last MP4 export failed: ffmpeg ran out of memory.')).toBeInTheDocument()
  })

  it('downloads the subtitles of a version that has a voiceover', async () => {
    const user = userEvent.setup()
    const saved = []
    const withSubtitles = { ...readyVersionFixture, hasSubtitles: true }

    URL.createObjectURL = vi.fn(() => 'blob:subtitles')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function recordClick() {
      saved.push({ href: this.getAttribute('href'), download: this.download })
    })
    render(
      <ProductionPanel
        video={productionVideo([withSubtitles])}
        version={withSubtitles}
        onSelectVersion={vi.fn()}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
        comments={emptyDraft()}
      />
    )
    global.fetch.mockClear()
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      blob: async () => new Blob(['1\n00:00:00,400 --> 00:00:02,000']),
    })

    await user.click(screen.getByRole('button', { name: 'Subtitles (.srt)' }))

    const subtitleCalls = global.fetch.mock.calls.filter(([url]) => url.endsWith('/subtitles'))

    expect(subtitleCalls).toHaveLength(1)
    expect(subtitleCalls[0][0]).toBe(`/api/videos/${storyboardVideoFixture.id}/versions/1/subtitles`)
    expect(subtitleCalls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(saved).toEqual([{ href: 'blob:subtitles', download: 'email-templates-v1.srt' }])
  })

  it('offers no subtitles for a version without a voiceover', () => {
    render(
      <ProductionPanel
        video={productionVideo([readyVersionFixture])}
        version={readyVersionFixture}
        onSelectVersion={vi.fn()}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
        comments={emptyDraft()}
      />
    )

    expect(screen.queryByRole('button', { name: 'Subtitles (.srt)' })).toBeNull()
  })

  it('lists the versions oldest first and picks one', async () => {
    const user = userEvent.setup()
    const onSelectVersion = vi.fn()
    const first = { ...readyVersionFixture, status: 'failed', error: 'Boot failed.', hasVideo: false }
    const second = { ...readyVersionFixture, version: 2 }

    render(
      <ProductionPanel
        video={productionVideo([second, first])}
        version={second}
        onSelectVersion={onSelectVersion}
        token="tok"
        onLogout={vi.fn()}
        busy={false}
        actions={idleActions()}
        comments={emptyDraft()}
      />
    )

    expect(screen.getAllByRole('button', { name: /^Version/ }).map(button => button.textContent)).toEqual([
      'Version 1',
      'Version 2',
    ])
    expect(screen.getByRole('button', { name: 'Version 2' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Version 1' }))

    expect(onSelectVersion).toHaveBeenCalledTimes(1)
    expect(onSelectVersion).toHaveBeenCalledWith(1)
  })
})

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
      />
    )

    expect(screen.getByText('This version was cancelled.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Make a variant' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(actions.retry).toHaveBeenCalledTimes(1)
    expect(actions.retry).toHaveBeenCalledWith(2)
  })

  it('locks the actions while another one runs', () => {
    const queued = { ...readyVersionFixture, status: 'queued', hasVideo: false }

    render(
      <ProductionPanel
        video={productionVideo([queued])}
        version={queued}
        onSelectVersion={vi.fn()}
        token="tok"
        onLogout={vi.fn()}
        busy={true}
        actions={idleActions()}
      />
    )

    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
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
      />
    )

    expect(screen.getByText('The last MP4 export failed: ffmpeg ran out of memory.')).toBeInTheDocument()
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

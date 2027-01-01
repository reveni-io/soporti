import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import StoryboardPanel from './StoryboardPanel.jsx'
import { storyboardVideoFixture } from '../__fixtures__/video.js'
import { toEditableScenes } from '../storyboard-edits.js'
import { STORYBOARD_SAVE_STATUS } from '../../../constants.js'

const SCENES = toEditableScenes(storyboardVideoFixture.storyboard)

function editor(overrides = {}) {
  return {
    scenes: SCENES,
    isEditable: true,
    status: STORYBOARD_SAVE_STATUS.IDLE,
    error: null,
    edit: vi.fn(),
    flush: vi.fn(),
    ...overrides,
  }
}

describe('StoryboardPanel', () => {
  it('shows the length against the one asked for, the format and the music', () => {
    const scenes = [{ ...SCENES[0], durationSeconds: 5 }, SCENES[1]]

    render(
      <StoryboardPanel video={storyboardVideoFixture} editor={editor({ scenes })} canGenerate onGenerate={vi.fn()} />
    )

    expect(screen.getByRole('heading', { name: 'Check every scene first' })).toBeInTheDocument()
    expect(screen.getByText('29 s of the 30 you asked for')).toBeInTheDocument()
    expect(screen.getByText('Wide 16:9')).toBeInTheDocument()
    expect(screen.getByText('♪ Lo-fi house, 112 bpm')).toBeInTheDocument()
  })

  it('says when the length is the one asked for', () => {
    render(<StoryboardPanel video={storyboardVideoFixture} editor={editor()} canGenerate onGenerate={vi.fn()} />)

    expect(screen.getByText('30 s, as you asked')).toBeInTheDocument()
  })

  it('shows the first scene big and every scene in the strip with its start', () => {
    render(<StoryboardPanel video={storyboardVideoFixture} editor={editor()} canGenerate onGenerate={vi.fn()} />)

    const strip = screen.getByRole('list', { name: 'Scenes' })

    expect(within(strip).getAllByRole('button')).toHaveLength(2)
    expect(within(strip).getByRole('button', { name: '1. Hook, from 0:00' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(strip).getByRole('button', { name: '2. Send, from 0:06' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('heading', { name: '1. Hook' })).toBeInTheDocument()
    expect(screen.getByText('The template editor opens')).toBeInTheDocument()
  })

  it('opens another scene from the strip', async () => {
    const user = userEvent.setup()

    render(<StoryboardPanel video={storyboardVideoFixture} editor={editor()} canGenerate onGenerate={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: /2\. Send/ }))

    expect(screen.getByRole('heading', { name: '2. Send' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Text on screen' })).toHaveValue('Live in minutes')
    expect(screen.getByText('The first email lands in the inbox')).toBeInTheDocument()
  })

  it('generates the video when allowed', async () => {
    const user = userEvent.setup()
    const onGenerate = vi.fn()
    const { rerender } = render(
      <StoryboardPanel video={storyboardVideoFixture} editor={editor()} canGenerate onGenerate={onGenerate} />
    )

    await user.click(screen.getByRole('button', { name: 'Generate video' }))
    expect(onGenerate).toHaveBeenCalledTimes(1)
    expect(onGenerate).toHaveBeenCalledWith()

    rerender(
      <StoryboardPanel video={storyboardVideoFixture} editor={editor()} canGenerate={false} onGenerate={onGenerate} />
    )
    expect(screen.getByRole('button', { name: 'Generate video' })).toBeDisabled()
  })

  it('lists what Soporti could not find before generating', () => {
    const video = {
      ...storyboardVideoFixture,
      storyboardNotices: { missingImages: ['Acme logo'], missingLibraries: ['@acme/calendar'] },
    }

    render(<StoryboardPanel video={video} editor={editor()} canGenerate onGenerate={vi.fn()} />)

    const notices = screen.getByRole('region', { name: 'Before you generate' })

    expect(notices).toHaveTextContent('so the video shows the name as text: Acme logo')
    expect(notices).toHaveTextContent('Soporti guessed how they look: @acme/calendar')
  })

  it('offers to add the repo of a missing library and to attach a missing image, once each', async () => {
    const user = userEvent.setup()
    const onAddRepo = vi.fn()
    const onAttachFiles = vi.fn()
    const video = {
      ...storyboardVideoFixture,
      storyboardNotices: {
        missingImages: ['Acme logo'],
        missingLibraries: ['@acme/calendar'],
        longNarrations: ['2. Pick a template'],
      },
    }

    render(
      <StoryboardPanel
        video={video}
        editor={editor()}
        canGenerate
        onGenerate={vi.fn()}
        onAddRepo={onAddRepo}
        onAttachFiles={onAttachFiles}
      />
    )

    const notices = screen.getByRole('region', { name: 'Before you generate' })
    await user.click(within(notices).getByRole('button', { name: 'Add the repo' }))

    expect(onAddRepo).toHaveBeenCalledTimes(1)
    expect(onAddRepo).toHaveBeenCalledWith()
    expect(onAttachFiles).not.toHaveBeenCalled()

    await user.click(within(notices).getByRole('button', { name: 'Attach a logo' }))

    expect(onAttachFiles).toHaveBeenCalledTimes(1)
    expect(onAttachFiles).toHaveBeenCalledWith()
    expect(within(notices).getAllByRole('button')).toHaveLength(2)
  })

  it('disables attaching a logo when the conversation cannot take another file', () => {
    const video = {
      ...storyboardVideoFixture,
      storyboardNotices: { missingImages: ['Acme logo'], missingLibraries: ['@acme/calendar'] },
    }

    render(
      <StoryboardPanel
        video={video}
        editor={editor()}
        canGenerate
        onGenerate={vi.fn()}
        onAddRepo={vi.fn()}
        onAttachFiles={vi.fn()}
        canAttachFiles={false}
      />
    )

    expect(screen.getByRole('button', { name: 'Attach a logo' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Add the repo' })).toBeEnabled()
  })

  it('names the scenes whose voiceover does not fit before generating', () => {
    const video = { ...storyboardVideoFixture, storyboardNotices: { longNarrations: ['2. Pick a template'] } }

    render(<StoryboardPanel video={video} editor={editor()} canGenerate onGenerate={vi.fn()} />)

    expect(screen.getByRole('region', { name: 'Before you generate' })).toHaveTextContent(
      'Their voiceover takes longer to say than the scene lasts. Shorten it or give them more time: 2. Pick a template'
    )
  })

  it('shows the voiceover of the selected scene only for a video that has one', () => {
    const voice = { playingId: null, loadingId: null, error: null, errorId: null, toggle: vi.fn() }
    const narrated = { ...storyboardVideoFixture, brief: { ...storyboardVideoFixture.brief, voiceover: true } }
    const scenes = SCENES.map(scene => ({ ...scene, narration: 'Pick one and send it.', narrationSeconds: 1.9 }))

    const { rerender } = render(
      <StoryboardPanel
        video={storyboardVideoFixture}
        editor={editor({ scenes })}
        voice={voice}
        canGenerate
        onGenerate={vi.fn()}
      />
    )

    expect(screen.queryByRole('textbox', { name: 'Voiceover' })).toBeNull()

    rerender(
      <StoryboardPanel video={narrated} editor={editor({ scenes })} voice={voice} canGenerate onGenerate={vi.fn()} />
    )
    expect(screen.getByRole('textbox', { name: 'Voiceover' })).toHaveValue('Pick one and send it.')
    expect(screen.getByRole('button', { name: 'Listen' })).toBeEnabled()
  })

  it('shows no notices for a storyboard that found everything or has none stored', () => {
    const video = { ...storyboardVideoFixture, storyboardNotices: { missingImages: [], missingLibraries: [] } }

    const { rerender } = render(<StoryboardPanel video={video} editor={editor()} canGenerate onGenerate={vi.fn()} />)

    expect(screen.queryByRole('region', { name: 'Before you generate' })).toBeNull()

    rerender(<StoryboardPanel video={storyboardVideoFixture} editor={editor()} canGenerate onGenerate={vi.fn()} />)
    expect(screen.queryByRole('region', { name: 'Before you generate' })).toBeNull()
  })

  it('says when the changes are being saved and when they are', () => {
    const { rerender } = render(
      <StoryboardPanel
        video={storyboardVideoFixture}
        editor={editor({ status: STORYBOARD_SAVE_STATUS.SAVING })}
        canGenerate
        onGenerate={vi.fn()}
      />
    )

    expect(screen.getAllByRole('status').map(status => status.textContent)).toContain('Saving…')

    rerender(
      <StoryboardPanel
        video={storyboardVideoFixture}
        editor={editor({ status: STORYBOARD_SAVE_STATUS.SAVED })}
        canGenerate
        onGenerate={vi.fn()}
      />
    )

    expect(screen.getAllByRole('status').map(status => status.textContent)).toContain('All changes saved')
  })

  it('shows a failed save with a way to try again', async () => {
    const user = userEvent.setup()
    const flush = vi.fn()

    render(
      <StoryboardPanel
        video={storyboardVideoFixture}
        editor={editor({ status: STORYBOARD_SAVE_STATUS.FAILED, error: 'Failed to save the storyboard', flush })}
        canGenerate
        onGenerate={vi.fn()}
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your last change is not saved yet: Failed to save the storyboard'
    )
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(flush).toHaveBeenCalledTimes(1)
    expect(flush).toHaveBeenCalledWith()
  })

  it('shows the storyboard of a video in production read-only and says so', () => {
    const video = {
      ...storyboardVideoFixture,
      stage: 'production',
      status: 'ready',
      storyboardNotices: { missingImages: ['Acme logo'], missingLibraries: [] },
    }

    render(
      <StoryboardPanel video={video} editor={editor({ isEditable: false })} canGenerate={false} onGenerate={vi.fn()} />
    )

    expect(
      screen.getByText('The video was made from this storyboard, so it can no longer be changed here.')
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Generate video' })).toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Before you generate' })).toBeNull()

    const selected = screen.getByRole('region', { name: 'Selected scene' })

    expect(within(selected).getAllByText('Emails that sound like you')).toHaveLength(2)
  })

  it('locks the storyboard while Soporti drafts it again', () => {
    const video = { ...storyboardVideoFixture, stage: 'drafting', status: 'drafting' }

    render(
      <StoryboardPanel video={video} editor={editor({ isEditable: false })} canGenerate={false} onGenerate={vi.fn()} />
    )

    expect(screen.getByText(/drafting the storyboard again/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete the scene' })).toBeNull()
  })
})

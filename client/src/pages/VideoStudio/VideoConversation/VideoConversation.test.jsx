import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VideoConversation from './VideoConversation.jsx'
import { storyboardVideoFixture } from '../__fixtures__/video.js'

describe('VideoConversation', () => {
  it('renders the user messages as plain text and Soporti messages as markdown', () => {
    render(
      <VideoConversation video={storyboardVideoFixture} token="tok" busy={false} onSend={vi.fn()} onRetry={vi.fn()} />
    )

    expect(screen.getByText('Explain email templates').closest('.message')).toHaveClass('message--user')
    expect(screen.getByText('storyboard').tagName).toBe('STRONG')
    expect(screen.getByText('storyboard').closest('.message')).toHaveClass('message--assistant')
  })

  it('shows the instants a sent message comments on, and the ones the next message carries', () => {
    const video = {
      ...storyboardVideoFixture,
      messages: [
        {
          id: 3,
          role: 'user',
          content: 'Bigger title here',
          version: 2,
          attachments: [],
          instants: [{ version: 1, second: 4.5, scene: { id: 'hook', title: 'Hook' } }],
        },
      ],
    }

    render(
      <VideoConversation
        video={video}
        token="tok"
        instants={[{ version: 1, second: 9, scene: null }]}
        onRemoveInstant={vi.fn()}
        busy={false}
        onSend={vi.fn()}
        onRetry={vi.fn()}
      />
    )

    expect(screen.getByRole('list', { name: 'Instants this message comments on' })).toHaveTextContent('0:04Hook')
    expect(screen.getByText('Bigger title here')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Instants in this message' })).toHaveTextContent('0:09')
  })

  it('locks the composer while the storyboard is drafted', () => {
    const video = { ...storyboardVideoFixture, status: 'drafting', stage: 'drafting' }

    render(<VideoConversation video={video} token="tok" busy={false} onSend={vi.fn()} onRetry={vi.fn()} />)

    expect(screen.getByRole('textbox', { name: 'Message' })).toBeDisabled()
    expect(screen.getByPlaceholderText('Soporti is drafting the storyboard…')).toBeInTheDocument()
  })

  it('offers to try again when the storyboard failed', async () => {
    const onRetry = vi.fn()
    const user = userEvent.setup()
    const video = { ...storyboardVideoFixture, storyboardError: 'The storyboard agent timed out.' }
    render(<VideoConversation video={video} token="tok" busy={false} onSend={vi.fn()} onRetry={onRetry} />)

    expect(screen.getByText('The storyboard agent timed out.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Try again' }))

    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('hides the failure while a new draft is running', () => {
    const video = {
      ...storyboardVideoFixture,
      status: 'drafting',
      stage: 'drafting',
      storyboardError: 'The storyboard agent timed out.',
    }

    render(<VideoConversation video={video} token="tok" busy={false} onSend={vi.fn()} onRetry={vi.fn()} />)

    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it.each([
    ['queued', null],
    ['running', 'preparing'],
    ['running', 'composing'],
  ])('adds a change to the next version while the latest version is %s %s', async (status, phase) => {
    const user = userEvent.setup()
    const onSend = vi.fn().mockResolvedValue(true)
    const video = {
      ...storyboardVideoFixture,
      status,
      stage: 'production',
      pendingRequest: null,
      versions: [{ version: 2, status, phase, previewReady: false }],
    }

    render(<VideoConversation video={video} token="tok" busy={false} onSend={onSend} onRetry={vi.fn()} />)

    expect(
      screen.getByText('Write here if something comes to mind: Soporti starts on it as soon as version 2 is ready.')
    ).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('What should change in the next version?'), 'Slower outro')
    await user.click(screen.getByRole('button', { name: 'Add to the next version' }))

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({ text: 'Slower outro', attachments: [] })
  })

  it('says a change sent while composing waits for the version being made', () => {
    const video = {
      ...storyboardVideoFixture,
      status: 'running',
      stage: 'production',
      pendingRequest: 'Slower outro',
      versions: [{ version: 2, status: 'running', phase: 'composing', previewReady: false }],
    }

    render(<VideoConversation video={video} token="tok" busy={false} onSend={vi.fn()} onRetry={vi.fn()} />)

    expect(screen.getByText('Added to the next version: it starts as soon as version 2 is ready.')).toBeInTheDocument()
  })

  it('keeps the changes for the next version when the version being made fails', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn().mockResolvedValue(true)
    const video = {
      ...storyboardVideoFixture,
      status: 'failed',
      stage: 'production',
      pendingRequest: 'Slower outro',
      versions: [{ version: 2, status: 'failed', phase: null, previewReady: false }],
    }

    render(<VideoConversation video={video} token="tok" busy={false} onSend={onSend} onRetry={vi.fn()} />)

    expect(
      screen.getByText('Your changes are kept for the next version: retry this one or send another change to start it.')
    ).toBeInTheDocument()
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Bigger logo')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({ text: 'Bigger logo', attachments: [] })
  })

  it('takes a change request while the MP4 of the latest version is exporting', async () => {
    const user = userEvent.setup()
    const onSend = vi.fn().mockResolvedValue(true)
    const video = {
      ...storyboardVideoFixture,
      status: 'ready',
      stage: 'production',
      versions: [{ version: 1, status: 'ready', phase: null, export: { status: 'running' } }],
    }
    render(<VideoConversation video={video} token="tok" busy={false} onSend={onSend} onRetry={vi.fn()} />)

    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'Slower outro')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend).toHaveBeenCalledWith({ text: 'Slower outro', attachments: [] })
    expect(screen.queryByText(/next version/)).toBeNull()
  })

  it('takes change requests without a hint once the version is ready', () => {
    const video = {
      ...storyboardVideoFixture,
      status: 'ready',
      stage: 'production',
      versions: [{ version: 1, status: 'ready', phase: null }],
    }

    render(<VideoConversation video={video} token="tok" busy={false} onSend={vi.fn()} onRetry={vi.fn()} />)

    expect(screen.getByRole('textbox', { name: 'Message' })).toBeEnabled()
    expect(screen.queryByText(/next version/)).toBeNull()
  })
})

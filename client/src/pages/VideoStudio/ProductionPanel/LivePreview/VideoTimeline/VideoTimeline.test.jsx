import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VideoTimeline from './VideoTimeline.jsx'

const SCENES = [
  { id: 'hook', start: 0, end: 6, title: 'Hook' },
  { id: 'send', start: 6, end: 30, title: 'Send' },
]

describe('VideoTimeline', () => {
  it('marks the instants of this message and the ones already sent, and seeks to one', async () => {
    const onSeek = vi.fn()
    const user = userEvent.setup()

    render(
      <VideoTimeline
        scenes={[]}
        timeline={{
          draft: [{ version: 1, second: 22, scene: null, at: 0.73 }],
          sent: [{ version: 1, second: 14, scene: null, at: 0.47 }],
          hasPins: true,
          currentScene: null,
        }}
        onSeek={onSeek}
      />
    )

    const sent = screen.getByRole('button', { name: 'Sent comment at 0:14' })

    expect(screen.getByRole('button', { name: 'Comment in this message at 0:22' })).toBeInTheDocument()
    expect(sent.style.getPropertyValue('--at')).toBe('0.47')
    expect(screen.queryByRole('list', { name: 'Scenes' })).not.toBeInTheDocument()

    await user.click(sent)

    expect(onSeek).toHaveBeenCalledTimes(1)
    expect(onSeek).toHaveBeenCalledWith(14)
  })

  it('shows the scenes, presses the one playing and seeks to the start of one', async () => {
    const onSeek = vi.fn()
    const user = userEvent.setup()

    render(
      <VideoTimeline
        scenes={SCENES}
        timeline={{ draft: [], sent: [], hasPins: false, currentScene: SCENES[1] }}
        onSeek={onSeek}
      />
    )

    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Hook' })).toHaveAttribute('aria-pressed', 'false')

    await user.click(screen.getByRole('button', { name: 'Hook' }))

    expect(onSeek).toHaveBeenCalledTimes(1)
    expect(onSeek).toHaveBeenCalledWith(0)
  })

  it('shows nothing with no scenes and no instants', () => {
    const { container } = render(
      <VideoTimeline
        scenes={[]}
        timeline={{ draft: [], sent: [], hasPins: false, currentScene: null }}
        onSeek={vi.fn()}
      />
    )

    expect(container).toBeEmptyDOMElement()
  })
})

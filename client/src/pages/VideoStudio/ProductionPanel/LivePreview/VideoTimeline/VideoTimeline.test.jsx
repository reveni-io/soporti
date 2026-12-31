import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VideoTimeline from './VideoTimeline.jsx'

const SCENES = [
  { id: 'hook', start: 0, end: 6, title: 'Hook' },
  { id: 'send', start: 6, end: 30, title: 'Send' },
]

describe('VideoTimeline', () => {
  it('marks the instants of this message and, in another tone, the ones already sent, and seeks to one', async () => {
    const onSeek = vi.fn()
    const user = userEvent.setup()
    render(
      <VideoTimeline
        duration={30}
        time={0}
        scenes={[]}
        draftInstants={[{ version: 1, second: 22, scene: null }]}
        sentInstants={[
          { version: 1, second: 14, scene: null },
          { version: 1, second: 22, scene: null },
        ]}
        onSeek={onSeek}
      />
    )

    const draft = screen.getByRole('button', { name: 'Comment in this message at 0:22' })
    const sent = screen.getByRole('button', { name: 'Sent comment at 0:14' })
    expect(draft).toHaveClass('video-timeline__pin--draft')
    expect(sent).not.toHaveClass('video-timeline__pin--draft')
    expect(screen.queryByRole('button', { name: 'Sent comment at 0:22' })).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Scenes' })).not.toBeInTheDocument()

    await user.click(sent)

    expect(onSeek).toHaveBeenCalledTimes(1)
    expect(onSeek).toHaveBeenCalledWith(14)
  })

  it('draws the scenes by their length, presses the one playing and seeks to the start of one', async () => {
    const onSeek = vi.fn()
    const user = userEvent.setup()
    render(
      <VideoTimeline duration={30} time={7} scenes={SCENES} draftInstants={[]} sentInstants={[]} onSeek={onSeek} />
    )

    expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Hook' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Hook' }).parentElement.style.getPropertyValue('--length')).toBe('6')

    await user.click(screen.getByRole('button', { name: 'Hook' }))

    expect(onSeek).toHaveBeenCalledTimes(1)
    expect(onSeek).toHaveBeenCalledWith(0)
  })

  it('shows nothing with no scenes and no instants', () => {
    const { container } = render(
      <VideoTimeline duration={30} time={0} scenes={[]} draftInstants={[]} sentInstants={[]} onSeek={vi.fn()} />
    )

    expect(container).toBeEmptyDOMElement()
  })
})

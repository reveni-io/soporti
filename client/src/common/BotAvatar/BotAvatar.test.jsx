import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { Botijo } from 'botijo/react'
import { faceOf, holdAvatarsStill } from '../../__tests__/bot-face.js'
import BotAvatar from './BotAvatar.jsx'

const FRAME_MS = 16
const LOOK_AROUND_MS = 1000

function eyesOf(container) {
  return container.querySelector('[data-b="eyeL"]').getAttribute('d')
}

describe('BotAvatar', () => {
  beforeEach(() => {
    holdAvatarsStill()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('renders a decorative avatar with the default size', () => {
    const { container } = render(<BotAvatar seed="seed-1" />)

    const avatar = container.querySelector('svg')
    expect(avatar).toHaveAttribute('width', '32')
    expect(avatar).toHaveAttribute('height', '32')
    expect(avatar).toHaveAttribute('aria-hidden', 'true')
    expect(avatar).toHaveClass('bot-avatar')
  })

  it('applies the size and class name it is given', () => {
    const { container } = render(<BotAvatar seed="seed-1" size={64} className="bots-panel__avatar" />)

    const avatar = container.querySelector('svg')
    expect(avatar).toHaveAttribute('width', '64')
    expect(avatar).toHaveClass('bot-avatar', 'bots-panel__avatar')
  })

  it('renders the same face for the same seed and a different one for another seed', () => {
    const { container: first } = render(<BotAvatar seed="seed-1" />)
    const { container: same } = render(<BotAvatar seed="seed-1" />)
    const { container: other } = render(<BotAvatar seed="seed-2" />)

    expect(faceOf(same)).toBe(faceOf(first))
    expect(faceOf(other)).not.toBe(faceOf(first))
  })

  it('draws the botijo with the picked shape, color, eyes, finish and mood', () => {
    const avatarStyle = { shape: 'cat', color: 'grape', eyes: 'big', finish: 'pearl', mood: 'love' }

    const { container: avatar } = render(<BotAvatar seed="seed-1" avatarStyle={avatarStyle} />)
    const { container: botijo } = render(
      <Botijo
        className="bot-avatar"
        name="seed-1"
        size={32}
        shape="cat"
        color="grape"
        eyes="big"
        finish="pearl"
        state="love"
      />
    )

    expect(faceOf(avatar)).toBe(faceOf(botijo))
  })

  it('takes from the seed whatever is not picked', () => {
    const { container: avatar } = render(<BotAvatar seed="seed-1" avatarStyle={{ color: 'cherry' }} />)
    const { container: botijo } = render(<Botijo className="bot-avatar" name="seed-1" size={32} color="cherry" />)

    expect(faceOf(avatar)).toBe(faceOf(botijo))
  })

  it('swaps the picked mood for a thinking face while it works', () => {
    const { container: happy } = render(<BotAvatar seed="seed-1" avatarStyle={{ mood: 'happy' }} />)
    const { container: busy } = render(<BotAvatar seed="seed-1" avatarStyle={{ mood: 'happy' }} isThinking />)
    const { container: botijo } = render(<Botijo className="bot-avatar" name="seed-1" size={32} state="thinking" />)

    expect(faceOf(busy)).toBe(faceOf(botijo))
    expect(faceOf(busy)).not.toBe(faceOf(happy))
  })

  describe('in motion', () => {
    beforeEach(() => {
      vi.restoreAllMocks()
      vi.useFakeTimers()
    })

    it('moves on its own unless it is asked to wait for the pointer', () => {
      const { container: lively } = render(<BotAvatar seed="seed-1" />)
      const { container: waiting } = render(<BotAvatar seed="seed-1" animate="hover" />)
      const restingFace = faceOf(waiting)

      vi.advanceTimersByTime(LOOK_AROUND_MS)

      expect(faceOf(lively)).not.toBe(restingFace)
      expect(faceOf(waiting)).toBe(restingFace)
    })

    it('keeps its eyes on the pointer only when it follows it', () => {
      const { container: still } = render(<BotAvatar seed="seed-1" />)
      const { container: following } = render(<BotAvatar seed="seed-1" isFollowingPointer />)

      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 900, clientY: 700 }))
      vi.advanceTimersByTime(LOOK_AROUND_MS + FRAME_MS)

      expect(eyesOf(following)).not.toBe(eyesOf(still))
    })
  })
})

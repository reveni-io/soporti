import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CATALOG, COLORS } from 'botijo'
import { faceOf, holdAvatarsStill } from '../../../../__tests__/bot-face.js'
import BotAvatar from '../../../../common/BotAvatar/BotAvatar.jsx'
import AvatarStudio from './AvatarStudio.jsx'

const STYLE = { shape: 'cloud', color: 'teal', eyes: 'big', finish: 'pearl', mood: 'happy' }

function group(name) {
  return within(screen.getByRole('group', { name }))
}

function optionIds(name) {
  return group(name)
    .getAllByRole('radio')
    .map(radio => radio.value)
}

function dotColor(radio) {
  return radio.parentElement.querySelector('.avatar-studio__dot').style.backgroundColor
}

function rgb(hex) {
  const value = parseInt(hex.slice(1), 16)

  return `rgb(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255})`
}

describe('AvatarStudio', () => {
  beforeEach(() => {
    holdAvatarsStill()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('marks the picked shape, color, eyes, finish and mood', () => {
    render(<AvatarStudio seed="seed-1" avatarStyle={STYLE} onPick={vi.fn()} onShuffle={vi.fn()} />)

    expect(group('Shape').getByRole('radio', { name: 'Cloud' })).toBeChecked()
    expect(group('Color').getByRole('radio', { name: 'Teal' })).toBeChecked()
    expect(group('Eyes').getByRole('radio', { name: 'Big' })).toBeChecked()
    expect(group('Finish').getByRole('radio', { name: 'Pearl' })).toBeChecked()
    expect(group('Mood').getByRole('radio', { name: 'Happy' })).toBeChecked()
  })

  it('offers every shape, color, pair of eyes and finish of the library, and moods it knows', () => {
    render(<AvatarStudio seed="seed-1" avatarStyle={STYLE} onPick={vi.fn()} onShuffle={vi.fn()} />)

    expect(optionIds('Shape').sort()).toEqual([...CATALOG.shape].sort())
    expect(optionIds('Color').sort()).toEqual([...CATALOG.color].sort())
    expect(optionIds('Eyes').sort()).toEqual([...CATALOG.eyes].sort())
    expect(optionIds('Finish').sort()).toEqual([...CATALOG.finish].sort())
    expect(optionIds('Mood')).toHaveLength(8)
    expect(CATALOG.state).toEqual(expect.arrayContaining(optionIds('Mood')))
  })

  it('hands each pick back as the trait and its value', async () => {
    const onPick = vi.fn()
    const user = userEvent.setup()
    render(<AvatarStudio seed="seed-1" avatarStyle={STYLE} onPick={onPick} onShuffle={vi.fn()} />)

    await user.click(group('Shape').getByRole('radio', { name: 'Bunny' }))
    await user.click(group('Color').getByRole('radio', { name: 'Bubblegum' }))
    await user.click(group('Eyes').getByRole('radio', { name: 'Dot' }))
    await user.click(group('Finish').getByRole('radio', { name: 'Matte' }))
    await user.click(group('Mood').getByRole('radio', { name: 'In love' }))

    expect(onPick).toHaveBeenCalledTimes(5)
    expect(onPick.mock.calls).toEqual([
      ['shape', 'bunny'],
      ['color', 'bubblegum'],
      ['eyes', 'dot'],
      ['finish', 'matte'],
      ['mood', 'love'],
    ])
  })

  it('shuffles on demand', async () => {
    const onShuffle = vi.fn()
    const user = userEvent.setup()
    render(<AvatarStudio seed="seed-1" avatarStyle={STYLE} onPick={vi.fn()} onShuffle={onShuffle} />)

    await user.click(screen.getByRole('button', { name: 'Shuffle avatar' }))

    expect(onShuffle).toHaveBeenCalledTimes(1)
  })

  it('previews every color as the library paints it', () => {
    render(<AvatarStudio seed="seed-1" avatarStyle={STYLE} onPick={vi.fn()} onShuffle={vi.fn()} />)

    expect(dotColor(group('Color').getByRole('radio', { name: 'Bubblegum' }))).toBe(rgb(COLORS.bubblegum))
    expect(dotColor(group('Color').getByRole('radio', { name: 'Ink' }))).toBe(rgb(COLORS.ink))
  })

  it('previews each option on the bot face', () => {
    render(<AvatarStudio seed="seed-1" avatarStyle={STYLE} onPick={vi.fn()} onShuffle={vi.fn()} />)

    const swatch = group('Shape').getByRole('radio', { name: 'Ghost' }).parentElement
    const { container: ghost } = render(
      <BotAvatar seed="seed-1" avatarStyle={{ ...STYLE, shape: 'ghost' }} size={30} animate="hover" />
    )
    expect(faceOf(swatch)).toBe(faceOf(ghost))
  })

  it('previews the eyes in a neutral mood, so a mood that closes them does not hide the difference', () => {
    render(<AvatarStudio seed="seed-1" avatarStyle={STYLE} onPick={vi.fn()} onShuffle={vi.fn()} />)

    const faces = group('Eyes')
      .getAllByRole('radio')
      .map(radio => faceOf(radio.parentElement))
    const { container: tall } = render(
      <BotAvatar seed="seed-1" avatarStyle={{ ...STYLE, eyes: 'tall', mood: 'idle' }} size={30} animate="hover" />
    )
    expect(new Set(faces).size).toBe(6)
    expect(faces).toContain(faceOf(tall))
  })

  it('thinks while the bot is being created', () => {
    const { container } = render(
      <AvatarStudio seed="seed-1" avatarStyle={STYLE} isThinking onPick={vi.fn()} onShuffle={vi.fn()} />
    )

    const { container: thinking } = render(<BotAvatar seed="seed-1" avatarStyle={STYLE} size={112} isThinking />)
    expect(faceOf(container.querySelector('.avatar-studio__stage'))).toBe(faceOf(thinking))
  })
})

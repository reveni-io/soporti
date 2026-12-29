import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { traitsOf } from 'botijo'
import { faceOf, holdAvatarsStill } from '../../../__tests__/bot-face.js'
import BotAvatar from '../../../common/BotAvatar/BotAvatar.jsx'
import BotFormModal from './BotFormModal.jsx'

const STAGE_SIZE = 112
const TRIAGER = {
  id: 3,
  name: 'Ticket triager',
  description: 'Reviews the new Zendesk tickets.',
  profile: 'tech',
  avatarSeed: 'seed-3',
  unreadCount: 0,
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function stageFace(container) {
  return faceOf(container.querySelector('.avatar-studio__stage'))
}

function pickerOption(group, option) {
  return within(screen.getByRole('group', { name: group })).getByRole('radio', { name: option })
}

beforeEach(() => {
  vi.restoreAllMocks()
  holdAvatarsStill()
})

describe('BotFormModal', () => {
  it('creates a bot with the name, description, profile and avatar picked', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ bot: { ...TRIAGER, id: 8 } }, 201))
    const onCreated = vi.fn()
    const user = userEvent.setup()
    render(<BotFormModal token="tok" onClose={vi.fn()} onCreated={onCreated} />)

    expect(screen.getByRole('dialog', { name: 'New bot' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create bot' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: /^support/i })).toBeChecked()

    await user.type(screen.getByRole('textbox', { name: 'Name' }), ' Ticket triager ')
    await user.type(screen.getByRole('textbox', { name: 'What is it for?' }), 'Reviews the new Zendesk tickets.')
    await user.click(screen.getByRole('radio', { name: /^tech/i }))
    await user.click(screen.getByRole('button', { name: 'Create bot' }))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toBe('/api/bots')
    expect(options.method).toBe('POST')
    const body = JSON.parse(options.body)
    expect(body).toEqual({
      name: 'Ticket triager',
      description: 'Reviews the new Zendesk tickets.',
      profile: 'tech',
      avatarSeed: expect.stringMatching(/^[0-9a-f]{32}$/),
      avatarStyle: {
        shape: expect.any(String),
        color: expect.any(String),
        eyes: expect.any(String),
        finish: 'gloss',
        mood: 'idle',
      },
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
    expect(onCreated).toHaveBeenCalledTimes(1)
    expect(onCreated).toHaveBeenCalledWith({ ...TRIAGER, id: 8 })
  })

  it('styles the avatar with the shape, color, eyes, finish and mood picked and sends them', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ bot: TRIAGER }, 201))
    const user = userEvent.setup()
    const { container } = render(<BotFormModal token="tok" onClose={vi.fn()} onCreated={vi.fn()} />)

    await user.click(pickerOption('Shape', 'Flower'))
    await user.click(pickerOption('Color', 'Teal'))
    await user.click(pickerOption('Eyes', 'Oval'))
    await user.click(pickerOption('Finish', 'Matte'))
    await user.click(pickerOption('Mood', 'Happy'))

    expect(pickerOption('Shape', 'Flower')).toBeChecked()
    expect(pickerOption('Color', 'Teal')).toBeChecked()
    expect(pickerOption('Eyes', 'Oval')).toBeChecked()
    expect(pickerOption('Finish', 'Matte')).toBeChecked()
    expect(pickerOption('Mood', 'Happy')).toBeChecked()

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Triager')
    await user.type(screen.getByRole('textbox', { name: 'What is it for?' }), 'Tickets')
    await user.click(screen.getByRole('button', { name: 'Create bot' }))

    const { avatarSeed, avatarStyle } = JSON.parse(global.fetch.mock.calls[0][1].body)
    expect(avatarStyle).toEqual({ shape: 'flower', color: 'teal', eyes: 'oval', finish: 'matte', mood: 'happy' })
    const { container: sent } = render(<BotAvatar seed={avatarSeed} avatarStyle={avatarStyle} size={STAGE_SIZE} />)
    expect(stageFace(container)).toBe(faceOf(sent))
  })

  it('shows that the bot is writing its greeting while it is created', async () => {
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    const { container } = render(<BotFormModal token="tok" onClose={vi.fn()} onCreated={vi.fn()} />)

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Triager')
    await user.type(screen.getByRole('textbox', { name: 'What is it for?' }), 'Tickets')
    await user.click(screen.getByRole('button', { name: 'Create bot' }))

    expect(screen.getByRole('status')).toHaveTextContent('Triager is writing its greeting…')
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled()
    const { avatarSeed } = JSON.parse(global.fetch.mock.calls[0][1].body)
    const { container: thinking } = render(<BotAvatar seed={avatarSeed} size={STAGE_SIZE} isThinking />)
    expect(stageFace(container)).toBe(faceOf(thinking))
  })

  it('cannot create a bot without a description', async () => {
    const user = userEvent.setup()
    render(<BotFormModal token="tok" onClose={vi.fn()} onCreated={vi.fn()} />)

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Triager')
    await user.type(screen.getByRole('textbox', { name: 'What is it for?' }), '   ')

    expect(screen.getByRole('button', { name: 'Create bot' })).toBeDisabled()
  })

  it('shuffles the avatar and sends the new one', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ bot: TRIAGER }, 201))
    const user = userEvent.setup()
    const { container } = render(<BotFormModal token="tok" onClose={vi.fn()} onCreated={vi.fn()} />)
    const before = stageFace(container)

    await user.click(screen.getByRole('button', { name: 'Shuffle avatar' }))
    const after = stageFace(container)
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Triager')
    await user.type(screen.getByRole('textbox', { name: 'What is it for?' }), 'Tickets')
    await user.click(screen.getByRole('button', { name: 'Create bot' }))

    const { avatarSeed, avatarStyle } = JSON.parse(global.fetch.mock.calls[0][1].body)
    const { container: sent } = render(<BotAvatar seed={avatarSeed} avatarStyle={avatarStyle} size={STAGE_SIZE} />)
    expect(after).not.toBe(before)
    expect(faceOf(sent)).toBe(after)
  })

  it('shows why the bot could not be created and stays open', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'You can only have 10 bots.' }, 422))
    const onCreated = vi.fn()
    const user = userEvent.setup()
    render(<BotFormModal token="tok" onClose={vi.fn()} onCreated={onCreated} />)

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Triager')
    await user.type(screen.getByRole('textbox', { name: 'What is it for?' }), 'Tickets')
    await user.click(screen.getByRole('button', { name: 'Create bot' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('You can only have 10 bots.')
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('logs out when creating the bot answers 401', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}, 401))
    const onLogout = vi.fn()
    const user = userEvent.setup()
    render(<BotFormModal token="tok" onClose={vi.fn()} onLogout={onLogout} onCreated={vi.fn()} />)

    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Triager')
    await user.type(screen.getByRole('textbox', { name: 'What is it for?' }), 'Tickets')
    await user.click(screen.getByRole('button', { name: 'Create bot' }))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('edits a bot starting from what it has', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ bot: { ...TRIAGER, name: 'Queue triager' } }))
    const { shape, color, eyes } = traitsOf('seed-3')
    const onUpdated = vi.fn()
    const user = userEvent.setup()
    render(<BotFormModal bot={TRIAGER} token="tok" onClose={vi.fn()} onUpdated={onUpdated} />)

    expect(screen.getByRole('dialog', { name: 'Edit bot' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'What is it for?' })).toHaveValue('Reviews the new Zendesk tickets.')
    expect(screen.getByRole('radio', { name: /^tech/i })).toBeChecked()

    await user.clear(screen.getByRole('textbox', { name: 'Name' }))
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Queue triager')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toBe('/api/bots/3')
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({
      name: 'Queue triager',
      description: 'Reviews the new Zendesk tickets.',
      profile: 'tech',
      avatarSeed: 'seed-3',
      avatarStyle: { shape, color, eyes, finish: 'gloss', mood: 'idle' },
    })
    expect(onUpdated).toHaveBeenCalledTimes(1)
    expect(onUpdated).toHaveBeenCalledWith({ ...TRIAGER, name: 'Queue triager' })
  })

  it('edits a styled bot starting from its avatar style', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ bot: TRIAGER }))
    const avatarStyle = { shape: 'cloud', color: 'lilac', eyes: 'dot', finish: 'flat', mood: 'sleeping' }
    const user = userEvent.setup()
    render(<BotFormModal bot={{ ...TRIAGER, avatarStyle }} token="tok" onClose={vi.fn()} onUpdated={vi.fn()} />)

    expect(pickerOption('Shape', 'Cloud')).toBeChecked()
    expect(pickerOption('Color', 'Lilac')).toBeChecked()
    expect(pickerOption('Eyes', 'Dot')).toBeChecked()
    expect(pickerOption('Finish', 'Flat')).toBeChecked()
    expect(pickerOption('Mood', 'Sleepy')).toBeChecked()

    await user.click(pickerOption('Shape', 'Hexagon'))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body).avatarStyle).toEqual({ ...avatarStyle, shape: 'hexagon' })
  })

  it('offers no delete while creating a bot', () => {
    render(<BotFormModal token="tok" onClose={vi.fn()} onCreated={vi.fn()} />)

    expect(screen.queryByRole('button', { name: 'Delete bot' })).not.toBeInTheDocument()
  })

  it('asks before deleting the bot', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ ok: true }))
    const onDeleted = vi.fn()
    const user = userEvent.setup()
    render(<BotFormModal bot={TRIAGER} token="tok" onClose={vi.fn()} onDeleted={onDeleted} />)

    await user.click(screen.getByRole('button', { name: 'Delete bot' }))

    expect(screen.getByRole('group', { name: 'Delete this bot?' })).toBeInTheDocument()
    expect(global.fetch).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))

    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toBe('/api/bots/3')
    expect(options.method).toBe('DELETE')
    expect(onDeleted).toHaveBeenCalledTimes(1)
    expect(onDeleted).toHaveBeenCalledWith(TRIAGER)
  })

  it('shows why the bot could not be deleted', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({}, 500))
    const onDeleted = vi.fn()
    const user = userEvent.setup()
    render(<BotFormModal bot={TRIAGER} token="tok" onClose={vi.fn()} onDeleted={onDeleted} />)

    await user.click(screen.getByRole('button', { name: 'Delete bot' }))
    await user.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to delete the bot')
    expect(onDeleted).not.toHaveBeenCalled()
  })

  it('closes without saving', async () => {
    global.fetch = vi.fn()
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<BotFormModal bot={TRIAGER} token="tok" onClose={onClose} onUpdated={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

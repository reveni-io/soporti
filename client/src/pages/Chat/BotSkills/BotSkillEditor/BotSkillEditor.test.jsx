import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BotSkillEditor from './BotSkillEditor.jsx'

const BOT = { id: 3, name: 'Ticket triager', description: 'Reviews tickets.', avatarSeed: 'seed-3' }
const SKILL = {
  id: 2,
  name: 'disputes-summary',
  whenToUse: 'When asked for the weekly disputes summary.',
  instructions: '1. Search the disputes.\n2. Answer with a table.',
  updatedAt: '2026-12-30T10:00:00.000Z',
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function serveSkill(saveResponse) {
  global.fetch = vi.fn().mockImplementation((url, options) => {
    if (options.method === 'PUT') return Promise.resolve(saveResponse)
    return Promise.resolve(respond({ skill: SKILL }))
  })
}

function saveCalls() {
  return global.fetch.mock.calls.filter(([, options]) => options.method === 'PUT')
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('BotSkillEditor', () => {
  it('shows a loading line while the skill loads', () => {
    global.fetch = vi.fn().mockReturnValue(new Promise(() => {}))

    render(<BotSkillEditor bot={BOT} skillName="disputes-summary" token="tok" onSaved={vi.fn()} onCancel={vi.fn()} />)

    expect(screen.getByText('Loading…')).toBeInTheDocument()
  })

  it('opens the skill with its whole instructions, ready to edit', async () => {
    serveSkill(respond({ skill: SKILL }))

    render(<BotSkillEditor bot={BOT} skillName="disputes-summary" token="tok" onSaved={vi.fn()} onCancel={vi.fn()} />)

    expect(await screen.findByRole('textbox', { name: 'Instructions' })).toHaveValue(SKILL.instructions)
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('disputes-summary')
    expect(screen.getByRole('textbox', { name: 'When to use it' })).toHaveValue(SKILL.whenToUse)
    expect(screen.getByText('43/300')).toBeInTheDocument()
    expect(screen.getByText(/applies the next time Ticket triager uses this skill/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  })

  it('saves the edited name, when to use it and instructions', async () => {
    serveSkill(respond({ skill: { ...SKILL, name: 'disputes-report' } }))
    const onSaved = vi.fn()
    const user = userEvent.setup()

    render(<BotSkillEditor bot={BOT} skillName="disputes-summary" token="tok" onSaved={onSaved} onCancel={vi.fn()} />)
    const name = await screen.findByRole('textbox', { name: 'Name' })
    await user.clear(name)
    await user.type(name, 'Disputes-Report')
    await user.clear(screen.getByRole('textbox', { name: 'When to use it' }))
    await user.type(screen.getByRole('textbox', { name: 'When to use it' }), 'Every Monday.')
    await user.type(screen.getByRole('textbox', { name: 'Instructions' }), '\n3. Add the total.')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(saveCalls()).toHaveLength(1)
    expect(saveCalls()[0][0]).toBe('/api/bots/3/skills/disputes-summary')
    expect(JSON.parse(saveCalls()[0][1].body)).toEqual({
      name: 'disputes-report',
      whenToUse: 'Every Monday.',
      instructions: `${SKILL.instructions}\n3. Add the total.`,
    })
  })

  it('points out a name the bot cannot use and does not save it', async () => {
    serveSkill(respond({ skill: SKILL }))
    const user = userEvent.setup()

    render(<BotSkillEditor bot={BOT} skillName="disputes-summary" token="tok" onSaved={vi.fn()} onCancel={vi.fn()} />)
    await user.type(await screen.findByRole('textbox', { name: 'Name' }), ' report')

    expect(screen.getByText(/Use lowercase letters, numbers and hyphens only/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  })

  it('does not save a skill without instructions', async () => {
    serveSkill(respond({ skill: SKILL }))
    const user = userEvent.setup()

    render(<BotSkillEditor bot={BOT} skillName="disputes-summary" token="tok" onSaved={vi.fn()} onCancel={vi.fn()} />)
    await user.clear(await screen.findByRole('textbox', { name: 'Instructions' }))

    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  })

  it('shows the reason the server refused the skill and keeps it open', async () => {
    serveSkill(respond({ error: 'When to use is too long (max 300 characters).' }, 400))
    const onSaved = vi.fn()
    const user = userEvent.setup()

    render(<BotSkillEditor bot={BOT} skillName="disputes-summary" token="tok" onSaved={onSaved} onCancel={vi.fn()} />)
    await user.type(await screen.findByRole('textbox', { name: 'When to use it' }), ' Also monthly.')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('When to use is too long (max 300 characters).')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('says another skill of the bot already has the new name', async () => {
    serveSkill(respond({ error: 'This bot already has a skill named "urgent-tickets".' }, 409))
    const user = userEvent.setup()

    render(<BotSkillEditor bot={BOT} skillName="disputes-summary" token="tok" onSaved={vi.fn()} onCancel={vi.fn()} />)
    const name = await screen.findByRole('textbox', { name: 'Name' })
    await user.clear(name)
    await user.type(name, 'urgent-tickets')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This bot already has a skill named "urgent-tickets".')
    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('urgent-tickets')
  })

  it('says the bot deleted or renamed the skill meanwhile, without losing what was written', async () => {
    serveSkill(respond({ error: 'Skill not found.' }, 404))
    const user = userEvent.setup()

    render(<BotSkillEditor bot={BOT} skillName="disputes-summary" token="tok" onSaved={vi.fn()} onCancel={vi.fn()} />)
    await user.type(await screen.findByRole('textbox', { name: 'Instructions' }), '\n3. Add the total.')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This skill is no longer there: the bot deleted or renamed it while you were editing. What you wrote is still here.'
    )
    expect(screen.getByRole('textbox', { name: 'Instructions' })).toHaveValue(
      `${SKILL.instructions}\n3. Add the total.`
    )
  })

  it('shows why the skill could not be opened', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Skill not found.' }, 404))

    render(<BotSkillEditor bot={BOT} skillName="disputes-summary" token="tok" onSaved={vi.fn()} onCancel={vi.fn()} />)

    expect(await screen.findByRole('alert')).toHaveTextContent('Skill not found.')
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('goes back without saving on cancel', async () => {
    serveSkill(respond({ skill: SKILL }))
    const onCancel = vi.fn()
    const user = userEvent.setup()

    render(<BotSkillEditor bot={BOT} skillName="disputes-summary" token="tok" onSaved={vi.fn()} onCancel={onCancel} />)
    await user.type(await screen.findByRole('textbox', { name: 'Instructions' }), ' changed')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(saveCalls()).toHaveLength(0)
  })
})

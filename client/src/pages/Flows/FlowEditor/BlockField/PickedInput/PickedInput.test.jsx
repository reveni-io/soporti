import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PickedInput from './PickedInput.jsx'
import { fieldsOf } from '../../../block-fields.js'

const VIEWS_URL_RE = /\/api\/user\/zendesk\/views$/
const GUARDS_URL_RE = /\/api\/user\/guards$/
const BOTS_URL_RE = /\/api\/bots$/

function fieldOf(type, key) {
  return fieldsOf(type).find(field => field.key === key)
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('PickedInput', () => {
  it('picks a Zendesk view by name and keeps its id', async () => {
    const onChange = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ views: [{ id: 360001, title: 'Escalations' }] }))

    render(<PickedInput field={fieldOf('zendesk_tickets', 'view')} token="tok" onChange={onChange} />)

    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'View' }), 'Escalations')

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(VIEWS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: '360001', title: 'Escalations' })
  })

  it('shows the view the block holds when it is no longer in Zendesk, not another one', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ views: [{ id: 360001, title: 'Escalations' }] }))

    render(
      <PickedInput
        field={fieldOf('zendesk_tickets', 'view')}
        value={{ id: '360009', title: 'Old queue' }}
        token="tok"
        onChange={vi.fn()}
      />
    )

    const select = await screen.findByRole('combobox', { name: 'View' })

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(VIEWS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
    expect(select).toHaveDisplayValue('Old queue (no longer available)')
    expect(screen.getByRole('option', { name: 'Escalations' }).selected).toBe(false)
  })

  it('picks one of the guards that can check a text', async () => {
    const onChange = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ guards: [{ id: 'legal', name: 'Legal' }] }))

    render(<PickedInput field={fieldOf('guard', 'guard')} token="tok" onChange={onChange} />)

    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Guard' }), 'Legal')

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(GUARDS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: 'legal', title: 'Legal' })
  })

  it('picks one of your bots', async () => {
    const onChange = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ bots: [{ id: 4, name: 'Ops' }] }))

    render(<PickedInput field={fieldOf('bot', 'bot')} value={null} token="tok" onChange={onChange} />)

    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Bot' }), 'Ops')

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(BOTS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: '4', title: 'Ops' })
  })

  it('says while the views load, and why they cannot be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Zendesk is not connected.' }, 500))

    render(<PickedInput field={fieldOf('zendesk_tickets', 'view')} token="tok" onChange={vi.fn()} />)

    expect(screen.getByText('Loading your views…')).toBeInTheDocument()
    expect(await screen.findByText('Zendesk is not connected.')).toBeInTheDocument()
  })
})

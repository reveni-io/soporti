import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PickedInput from './PickedInput.jsx'
import { fieldsOf } from '../../../block-fields.js'

function fieldOf(type, key) {
  return fieldsOf(type).find(field => field.key === key)
}

describe('PickedInput', () => {
  it('picks a Zendesk view by name and keeps its id', async () => {
    const onChange = vi.fn()
    const show = vi.fn()
    const picks = { lists: { view: { config: { views: [{ id: 360001, title: 'Escalations' }] }, error: null } }, show }

    render(<PickedInput field={fieldOf('zendesk_tickets', 'view')} picks={picks} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'View' }), 'Escalations')

    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith('view')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: '360001', title: 'Escalations' })
  })

  it('shows the view the block holds when it is no longer in Zendesk, not another one', () => {
    const picks = {
      lists: { view: { config: { views: [{ id: 360001, title: 'Escalations' }] }, error: null } },
      show: vi.fn(),
    }

    render(
      <PickedInput
        field={fieldOf('zendesk_tickets', 'view')}
        value={{ id: '360009', title: 'Old queue' }}
        picks={picks}
        onChange={vi.fn()}
      />
    )

    expect(screen.getByRole('combobox', { name: 'View' })).toHaveDisplayValue('Old queue (no longer available)')
    expect(screen.getByRole('option', { name: 'Escalations' }).selected).toBe(false)
  })

  it('picks one of the guards that can check a text', async () => {
    const onChange = vi.fn()
    const show = vi.fn()
    const picks = { lists: { guard: { config: { guards: [{ id: 'legal', name: 'Legal' }] }, error: null } }, show }

    render(<PickedInput field={fieldOf('guard', 'guard')} picks={picks} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Guard' }), 'Legal')

    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith('guard')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: 'legal', title: 'Legal' })
  })

  it('picks one of your bots', async () => {
    const onChange = vi.fn()
    const show = vi.fn()
    const picks = { lists: { bot: { config: { bots: [{ id: 4, name: 'Ops' }] }, error: null } }, show }

    render(<PickedInput field={fieldOf('bot', 'bot')} value={null} picks={picks} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Bot' }), 'Ops')

    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith('bot')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: '4', title: 'Ops' })
  })

  it('shows the views while it is on screen, says while they load, and why they cannot be loaded', () => {
    const hide = vi.fn()
    const show = vi.fn(() => hide)
    const field = fieldOf('zendesk_tickets', 'view')

    const { rerender, unmount } = render(<PickedInput field={field} picks={{ lists: {}, show }} onChange={vi.fn()} />)

    expect(screen.getByText('Loading your views…')).toBeInTheDocument()
    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith('view')

    rerender(
      <PickedInput
        field={field}
        picks={{ lists: { view: { config: null, error: 'Zendesk is not connected.' } }, show }}
        onChange={vi.fn()}
      />
    )

    expect(screen.getByText('Zendesk is not connected.')).toBeInTheDocument()
    expect(hide).not.toHaveBeenCalled()

    unmount()

    expect(hide).toHaveBeenCalledTimes(1)
    expect(hide).toHaveBeenCalledWith()
  })
})

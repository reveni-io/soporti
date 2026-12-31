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
    const load = vi.fn()
    const picks = { lists: { view: { config: { views: [{ id: 360001, title: 'Escalations' }] }, error: null } }, load }

    render(<PickedInput field={fieldOf('zendesk_tickets', 'view')} picks={picks} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'View' }), 'Escalations')

    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith('view')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: '360001', title: 'Escalations' })
  })

  it('shows the view the block holds when it is no longer in Zendesk, not another one', () => {
    const picks = {
      lists: { view: { config: { views: [{ id: 360001, title: 'Escalations' }] }, error: null } },
      load: vi.fn(),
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
    const load = vi.fn()
    const picks = { lists: { guard: { config: { guards: [{ id: 'legal', name: 'Legal' }] }, error: null } }, load }

    render(<PickedInput field={fieldOf('guard', 'guard')} picks={picks} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Guard' }), 'Legal')

    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith('guard')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: 'legal', title: 'Legal' })
  })

  it('picks one of your bots', async () => {
    const onChange = vi.fn()
    const load = vi.fn()
    const picks = { lists: { bot: { config: { bots: [{ id: 4, name: 'Ops' }] }, error: null } }, load }

    render(<PickedInput field={fieldOf('bot', 'bot')} value={null} picks={picks} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Bot' }), 'Ops')

    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith('bot')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: '4', title: 'Ops' })
  })

  it('asks for the views, says while they load, and why they cannot be loaded', () => {
    const load = vi.fn()
    const field = fieldOf('zendesk_tickets', 'view')

    const { rerender } = render(<PickedInput field={field} picks={{ lists: {}, load }} onChange={vi.fn()} />)

    expect(screen.getByText('Loading your views…')).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith('view')

    rerender(
      <PickedInput
        field={field}
        picks={{ lists: { view: { config: null, error: 'Zendesk is not connected.' } }, load }}
        onChange={vi.fn()}
      />
    )

    expect(screen.getByText('Zendesk is not connected.')).toBeInTheDocument()
  })
})

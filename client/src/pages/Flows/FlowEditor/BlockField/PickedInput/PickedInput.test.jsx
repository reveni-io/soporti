import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PickedInput from './PickedInput.jsx'
import { fieldsOf } from '../../../block-fields.js'
import {
  FLOW_BOT_BLOCK,
  FLOW_BOT_FIELD,
  FLOW_GUARD_BLOCK,
  FLOW_GUARD_FIELD,
  FLOW_VIEW_FIELD,
  FLOW_ZENDESK_TICKETS_BLOCK,
} from '../../../../../constants.js'

const VIEW_TITLE = 'Escalations'
const VIEW_ID = 360001

function fieldOf(type, key) {
  return fieldsOf(type).find(field => field.key === key)
}

describe('PickedInput', () => {
  it('picks a Zendesk view by name and keeps its id', async () => {
    const onChange = vi.fn()
    const show = vi.fn()
    const picks = { lists: { view: { config: { views: [{ id: VIEW_ID, title: VIEW_TITLE }] }, error: null } }, show }

    render(<PickedInput field={fieldOf(FLOW_ZENDESK_TICKETS_BLOCK, 'view')} picks={picks} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'View' }), VIEW_TITLE)

    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith(FLOW_VIEW_FIELD)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: String(VIEW_ID), title: VIEW_TITLE })
  })

  it('shows the view the block holds when it is no longer in Zendesk, not another one', () => {
    const picks = {
      lists: { view: { config: { views: [{ id: VIEW_ID, title: VIEW_TITLE }] }, error: null } },
      show: vi.fn(),
    }

    render(
      <PickedInput
        field={fieldOf(FLOW_ZENDESK_TICKETS_BLOCK, 'view')}
        value={{ id: '360009', title: 'Old queue' }}
        picks={picks}
        onChange={vi.fn()}
      />
    )

    expect(screen.getByRole('combobox', { name: 'View' })).toHaveDisplayValue('Old queue (no longer available)')
    expect(screen.getByRole('option', { name: VIEW_TITLE }).selected).toBe(false)
  })

  it('picks one of the guards that can check a text', async () => {
    const onChange = vi.fn()
    const show = vi.fn()
    const picks = { lists: { guard: { config: { guards: [{ id: 'legal', name: 'Legal' }] }, error: null } }, show }

    render(<PickedInput field={fieldOf(FLOW_GUARD_BLOCK, 'guard')} picks={picks} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Guard' }), 'Legal')

    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith(FLOW_GUARD_FIELD)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: 'legal', title: 'Legal' })
  })

  it('picks one of your bots', async () => {
    const onChange = vi.fn()
    const show = vi.fn()
    const picks = { lists: { bot: { config: { bots: [{ id: 4, name: 'Ops' }] }, error: null } }, show }

    render(<PickedInput field={fieldOf(FLOW_BOT_BLOCK, 'bot')} value={null} picks={picks} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Bot' }), 'Ops')

    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith(FLOW_BOT_FIELD)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ id: '4', title: 'Ops' })
  })

  it('shows the views while it is on screen, says while they load, and why they cannot be loaded', () => {
    const hide = vi.fn()
    const show = vi.fn(() => hide)
    const field = fieldOf(FLOW_ZENDESK_TICKETS_BLOCK, 'view')

    const { rerender, unmount } = render(<PickedInput field={field} picks={{ lists: {}, show }} onChange={vi.fn()} />)

    expect(screen.getByText('Loading your views…')).toBeInTheDocument()
    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith(FLOW_VIEW_FIELD)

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

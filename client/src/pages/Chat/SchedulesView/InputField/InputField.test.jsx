import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import InputField from './InputField.jsx'

const ZENDESK_INPUT = {
  source: 'zendesk',
  mode: 'each',
  views: [{ id: '360001', title: 'Legal' }],
  statuses: ['new', 'open'],
  includeOtherTickets: false,
}
const GMAIL_INPUT = { source: 'gmail', mode: 'each', query: 'label:legal' }

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ views: [{ id: 360001, title: 'Legal', personal: false }], truncated: false }),
  })
})

describe('InputField', () => {
  it('explains that a run without input works as today', () => {
    const onLogout = vi.fn()
    render(<InputField token="tok" onLogout={onLogout} input={null} frequency="hourly" onChange={vi.fn()} />)

    expect(screen.getByRole('button', { name: 'None' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Without input a run works as today/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Run the agent' })).not.toBeInTheDocument()
  })

  it('starts a zendesk input with the new and open statuses when it is picked', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<InputField token="tok" onLogout={vi.fn()} input={null} frequency="hourly" onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: 'Zendesk tickets' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({
      source: 'zendesk',
      mode: 'each',
      views: [],
      statuses: ['new', 'open'],
      includeOtherTickets: false,
    })
  })

  it('drops the input when none is picked', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<InputField token="tok" onLogout={vi.fn()} input={GMAIL_INPUT} frequency="hourly" onChange={onChange} />)

    await user.click(screen.getByRole('button', { name: 'None' }))

    expect(onChange).toHaveBeenCalledWith(null)
  })

  it('toggles the zendesk statuses and keeps them in zendesk order', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<InputField token="tok" onLogout={vi.fn()} input={ZENDESK_INPUT} frequency="hourly" onChange={onChange} />)
    const statuses = screen.getByRole('group', { name: 'Status' })

    expect(screen.getByRole('button', { name: 'Open' })).toHaveAttribute('aria-pressed', 'true')
    expect(statuses).toHaveTextContent('NewOpenPendingOn-holdSolvedClosed')

    await user.click(screen.getByRole('button', { name: 'On-hold' }))
    await user.click(screen.getByRole('button', { name: 'New' }))

    expect(onChange).toHaveBeenNthCalledWith(1, { ...ZENDESK_INPUT, statuses: ['new', 'open', 'hold'] })
    expect(onChange).toHaveBeenNthCalledWith(2, { ...ZENDESK_INPUT, statuses: ['open'] })
  })

  it('attaches the other tickets of the customer when the box is ticked', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<InputField token="tok" onLogout={vi.fn()} input={ZENDESK_INPUT} frequency="hourly" onChange={onChange} />)

    await user.click(screen.getByRole('checkbox', { name: /Also attach the customer’s other tickets/ }))

    expect(onChange).toHaveBeenCalledWith({ ...ZENDESK_INPUT, includeOtherTickets: true })
  })

  it('edits the gmail search', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(
      <InputField
        token="tok"
        onLogout={vi.fn()}
        input={{ ...GMAIL_INPUT, query: '' }}
        frequency="daily"
        onChange={onChange}
      />
    )

    await user.type(screen.getByRole('textbox', { name: 'Gmail search' }), 'x')

    expect(onChange).toHaveBeenCalledWith({ ...GMAIL_INPUT, query: 'x' })
    expect(screen.getByText(/that you did not send yourself/)).toBeInTheDocument()
  })

  it('picks whether the agent runs once per item or once with all of them', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<InputField token="tok" onLogout={vi.fn()} input={GMAIL_INPUT} frequency="daily" onChange={onChange} />)

    expect(screen.getByRole('button', { name: /Once per thread/ })).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByText('Up to 200 threads a run. The first run looks back one day, its cadence.')
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Once with all of them/ }))

    expect(onChange).toHaveBeenCalledWith({ ...GMAIL_INPUT, mode: 'all' })
  })

  it('shows the note about the sources when there is one', () => {
    render(
      <InputField
        token="tok"
        onLogout={vi.fn()}
        input={GMAIL_INPUT}
        frequency="daily"
        sourcesNote="Pick Gmail under Sources too."
        onChange={vi.fn()}
      />
    )

    expect(screen.getByText('Pick Gmail under Sources too.')).toBeInTheDocument()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BlockField from './BlockField.jsx'
import { fieldsOf } from '../block-fields.js'

function fieldOf(type, key) {
  return fieldsOf(type).find(field => field.key === key)
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('BlockField', () => {
  it('writes text and inserts what earlier blocks give', async () => {
    const onChange = vi.fn()

    render(
      <BlockField
        field={fieldOf('slack_message', 'text')}
        values={{ text: 'Urgent:' }}
        data={['@triage.summary']}
        onChange={onChange}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: '@triage.summary' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Hi' } })

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenNthCalledWith(1, { text: 'Urgent: @triage.summary' })
    expect(onChange).toHaveBeenNthCalledWith(2, { text: 'Hi' })
  })

  it('says what each field a text uses holds', () => {
    render(
      <BlockField
        field={fieldOf('agent', 'prompt')}
        values={{ prompt: '@ticket.body Is it urgent? @ticket.body @gone.text' }}
        data={['@ticket.body', '@ticket.subject']}
        about={{ '@ticket.body': 'the last message of the customer', '@ticket.subject': 'the ticket subject' }}
        onChange={vi.fn()}
      />
    )

    expect(screen.getByRole('button', { name: '@ticket.subject' })).toHaveAttribute('title', 'the ticket subject')
    expect(screen.getAllByText(/^is /)).toHaveLength(1)
    expect(screen.getByText(/is the last message of the customer\./)).toHaveTextContent(
      '@ticket.body is the last message of the customer.'
    )
  })

  it('says who answers', () => {
    const onChange = vi.fn()

    render(<BlockField field={fieldOf('question', 'who')} values={{}} data={[]} onChange={onChange} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Who answers' }), { target: { value: 'ana@example.com' } })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ who: 'ana@example.com' })
  })

  it('picks one option, with the first one picked until another is', async () => {
    const onChange = vi.fn()

    render(<BlockField field={fieldOf('approval', 'wait')} values={{}} data={[]} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'No limit' }))

    expect(screen.getByRole('button', { name: '1 day' })).toHaveAttribute('aria-pressed', 'true')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ wait: 'none' })
    expect(screen.getByText('With no answer in time, it counts as a No.')).toBeInTheDocument()
  })

  it('looks at a field an earlier block gives, or says to join one first', async () => {
    const onChange = vi.fn()
    const field = fieldOf('condition', 'field')

    const { rerender } = render(<BlockField field={field} values={{}} data={['@triage.urgency']} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: '@triage.urgency' }))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ field: '@triage.urgency' })

    rerender(<BlockField field={field} values={{}} data={[]} onChange={onChange} />)
    expect(screen.getByText('Join a block before this one to look at what it gives.')).toBeInTheDocument()
  })

  it('asks for the day only when the schedule is weekly or monthly', async () => {
    const onChange = vi.fn()
    const field = fieldOf('schedule', 'day')

    const { rerender, container } = render(
      <BlockField field={field} values={{ repeats: 'daily' }} data={[]} onChange={onChange} />
    )
    expect(container).toBeEmptyDOMElement()

    rerender(<BlockField field={field} values={{ repeats: 'weekly', day: 1 }} data={[]} onChange={onChange} />)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Day' }), 'Friday')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith({ repeats: 'weekly', day: 5 })

    rerender(<BlockField field={field} values={{ repeats: 'monthly' }} data={[]} onChange={onChange} />)
    expect(screen.getAllByRole('option')).toHaveLength(28)
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Day' }), '15')
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith({ repeats: 'monthly', day: 15 })
  })

  it('moves the day to the first one when it does not fit the new cadence', async () => {
    const onChange = vi.fn()
    const field = fieldOf('schedule', 'repeats')

    const { rerender } = render(
      <BlockField field={field} values={{ repeats: 'monthly', day: 28 }} data={[]} onChange={onChange} />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Every week' }))
    rerender(<BlockField field={field} values={{ repeats: 'weekly', day: 0 }} data={[]} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Every month' }))
    rerender(<BlockField field={field} values={{ repeats: 'daily', day: 3 }} data={[]} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Every week' }))

    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange).toHaveBeenNthCalledWith(1, { repeats: 'weekly', day: 1 })
    expect(onChange).toHaveBeenNthCalledWith(2, { repeats: 'monthly', day: 1 })
    expect(onChange).toHaveBeenNthCalledWith(3, { repeats: 'weekly', day: 3 })
  })

  it('sets the time a schedule runs at', () => {
    const onChange = vi.fn()

    render(<BlockField field={fieldOf('schedule', 'at')} values={{}} data={[]} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('At'), { target: { value: '09:30' } })

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ at: '09:30' })
  })

  it('picks a Zendesk view by name and keeps its id', async () => {
    const onChange = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(respond({ views: [{ id: 360001, title: 'Escalations' }] }))

    render(
      <BlockField field={fieldOf('zendesk_tickets', 'view')} values={{}} data={[]} token="tok" onChange={onChange} />
    )
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'View' }), 'Escalations')

    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/user\/zendesk\/views$/)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ view: { id: '360001', title: 'Escalations' } })
  })

  it('picks one of the guards that can check a text', async () => {
    const onChange = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(respond({ guards: [{ id: 'legal', name: 'Legal' }] }))

    render(<BlockField field={fieldOf('guard', 'guard')} values={{}} data={[]} token="tok" onChange={onChange} />)
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Guard' }), 'Legal')

    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/user\/guards$/)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ guard: { id: 'legal', title: 'Legal' } })
  })

  it('picks one of your bots', async () => {
    const onChange = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(respond({ bots: [{ id: 4, name: 'Ops' }] }))

    render(<BlockField field={fieldOf('bot', 'bot')} values={{}} data={[]} token="tok" onChange={onChange} />)
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Bot' }), 'Ops')

    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/bots$/)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ bot: { id: '4', title: 'Ops' } })
  })

  it('picks the Shortcut team of a new story, and asks for the story only to comment on one', async () => {
    const onChange = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(respond({ teams: [{ id: 'team-1', name: 'Support' }] }))

    const { rerender } = render(
      <BlockField field={fieldOf('shortcut_story', 'team')} values={{}} data={[]} token="tok" onChange={onChange} />
    )
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Team' }), 'Support')
    expect(global.fetch.mock.calls[0][0]).toMatch(/\/api\/user\/shortcut\/teams$/)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ team: { id: 'team-1', title: 'Support' } })
    expect(screen.queryByRole('textbox', { name: 'Story' })).toBeNull()

    rerender(
      <BlockField
        field={fieldOf('shortcut_story', 'story')}
        values={{ how: 'comment' }}
        data={[]}
        onChange={onChange}
      />
    )
    expect(screen.getByRole('textbox', { name: 'Story' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Team' })).toBeNull()
  })

  it('says why the views or the sources cannot be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Zendesk is not connected.' }, 500))

    render(
      <BlockField field={fieldOf('zendesk_tickets', 'view')} values={{}} data={[]} token="tok" onChange={vi.fn()} />
    )
    expect(screen.getByText('Loading your views…')).toBeInTheDocument()
    expect(await screen.findByText('Zendesk is not connected.')).toBeInTheDocument()
  })

  it('lets the agent read every source a person can pick until some are turned off', async () => {
    const onChange = vi.fn()
    global.fetch = vi.fn().mockResolvedValue(
      respond({
        integrations: [
          { id: 'shopify', name: 'Shopify', selectable: true },
          { id: 'notion', name: 'Notion', selectable: true },
          { id: 'web', name: 'Web', selectable: false },
        ],
      })
    )

    const field = fieldOf('agent', 'sources')

    const { rerender } = render(<BlockField field={field} values={{}} data={[]} token="tok" onChange={onChange} />)
    expect(screen.getByText('Loading your sources…')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Shopify' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Notion' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Web' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Notion' }))

    rerender(
      <BlockField
        field={field}
        values={{ sources: ['integration:shopify'] }}
        data={[]}
        token="tok"
        onChange={onChange}
      />
    )
    expect(screen.getByRole('button', { name: 'Notion' })).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(screen.getByRole('button', { name: 'Shopify' }))
    await userEvent.click(screen.getByRole('button', { name: 'Notion' }))

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenNthCalledWith(1, { sources: ['integration:shopify'] })
    expect(onChange).toHaveBeenNthCalledWith(2, { sources: [] })
  })

  it('says why the sources cannot be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Failed to load the integrations.' }, 500))

    render(<BlockField field={fieldOf('agent', 'sources')} values={{}} data={[]} token="tok" onChange={vi.fn()} />)

    expect(await screen.findByText('Failed to load the integrations.')).toBeInTheDocument()
  })

  it('names up to three fields the agent gives back', async () => {
    const onChange = vi.fn()
    const field = fieldOf('agent', 'outputs')

    const { rerender } = render(<BlockField field={field} values={{}} data={[]} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add field' }))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith({ outputs: ['field_1'] })

    rerender(<BlockField field={field} values={{ outputs: ['field_2'] }} data={[]} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Add field' }))
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith({ outputs: ['field_2', 'field_1'] })

    rerender(<BlockField field={field} values={{ outputs: ['a', 'b', 'c'] }} data={[]} onChange={onChange} />)
    fireEvent.change(screen.getAllByRole('textbox', { name: 'Field name' })[1], { target: { value: 'Next Step' } })
    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange).toHaveBeenLastCalledWith({ outputs: ['a', 'next_step', 'c'] })

    await userEvent.click(screen.getByRole('button', { name: 'Remove a' }))
    expect(onChange).toHaveBeenCalledTimes(4)
    expect(onChange).toHaveBeenLastCalledWith({ outputs: ['b', 'c'] })
    expect(screen.getByRole('button', { name: 'Add field' })).toBeDisabled()
  })

  it('keeps a field name the server would refuse out of the flow and says why', () => {
    const onChange = vi.fn()

    render(
      <BlockField field={fieldOf('agent', 'outputs')} values={{ outputs: ['a', 'b'] }} data={[]} onChange={onChange} />
    )
    const second = screen.getAllByRole('textbox', { name: 'Field name' })[1]
    fireEvent.change(second, { target: { value: '2nd' } })
    fireEvent.change(second, { target: { value: '' } })
    fireEvent.change(second, { target: { value: 'a' } })

    expect(onChange).not.toHaveBeenCalled()
    expect(second).toHaveValue('a')
    expect(second).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Start with a letter and use a name no other field has. It keeps “b”.')).toBeInTheDocument()
  })
})

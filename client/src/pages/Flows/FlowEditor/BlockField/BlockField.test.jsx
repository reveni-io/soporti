import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BlockField from './BlockField.jsx'
import { fieldsOf } from '../../block-fields.js'

const ABOUT_LINE_RE = /^is /
const CUSTOMER_MESSAGE_ABOUT_RE = /is the last message of the customer\./

function fieldOf(type, key) {
  return fieldsOf(type).find(field => field.key === key)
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
    await userEvent.tripleClick(screen.getByRole('textbox', { name: 'Message' }))
    await userEvent.paste('Hi')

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
    expect(screen.getAllByText(ABOUT_LINE_RE)).toHaveLength(1)
    expect(screen.getByText(CUSTOMER_MESSAGE_ABOUT_RE)).toHaveTextContent(
      '@ticket.body is the last message of the customer.'
    )
  })

  it('says who answers', async () => {
    const onChange = vi.fn()

    render(<BlockField field={fieldOf('question', 'who')} values={{}} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByRole('textbox', { name: 'Who answers' }))
    await userEvent.paste('ana@example.com')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ who: 'ana@example.com' })
  })

  it('picks one option, with the first one picked until another is', async () => {
    const onChange = vi.fn()

    render(<BlockField field={fieldOf('approval', 'wait')} values={{}} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'No limit' }))

    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['1 day', '1 hour', 'No limit'])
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

  it('moves the day to the first one when it switches between a day of the week and a day of the month', async () => {
    const onChange = vi.fn()
    const field = fieldOf('schedule', 'repeats')

    const { rerender } = render(
      <BlockField field={field} values={{ repeats: 'monthly', day: 5 }} data={[]} onChange={onChange} />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Every week' }))

    rerender(<BlockField field={field} values={{ repeats: 'weekly', day: 3 }} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Every month' }))

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenNthCalledWith(1, { repeats: 'weekly', day: 1 })
    expect(onChange).toHaveBeenNthCalledWith(2, { repeats: 'monthly', day: 1 })
  })

  it('keeps the day when the new cadence has none, so it is still there when the day comes back', async () => {
    const onChange = vi.fn()
    const field = fieldOf('schedule', 'repeats')

    render(<BlockField field={field} values={{ repeats: 'weekly', day: 0 }} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'Every day' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ repeats: 'daily', day: 0 })
  })

  it('sets the time a schedule runs at', async () => {
    const onChange = vi.fn()

    render(<BlockField field={fieldOf('schedule', 'at')} values={{}} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByLabelText('At'))
    await userEvent.paste('09:30')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ at: '09:30' })
  })

  it('picks the Shortcut team of a new story, and asks for the story only to comment on one', async () => {
    const onChange = vi.fn()
    const load = vi.fn()
    const picks = { lists: { team: { config: { teams: [{ id: 'team-1', name: 'Support' }] }, error: null } }, load }

    const { rerender } = render(
      <BlockField field={fieldOf('shortcut_story', 'team')} values={{}} data={[]} picks={picks} onChange={onChange} />
    )

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Team' }), 'Support')

    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith('team')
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
})

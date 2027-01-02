import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BlockField from './BlockField.jsx'
import { fieldsOf } from '../../block-fields.js'
import {
  FLOW_AGENT_BLOCK,
  FLOW_APPROVAL_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_FIRST_DAY,
  FLOW_QUESTION_BLOCK,
  FLOW_REPEATS,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SHORTCUT_COMMENT,
  FLOW_SHORTCUT_STORY_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_TEAM_FIELD,
  FLOW_TIME_DAY,
  FLOW_TIME_HOUR,
  FLOW_TIME_NONE,
  FLOW_WAIT_TIMES,
  SCHEDULE_DAILY,
  SCHEDULE_MONTHLY,
  SCHEDULE_MONTH_DAY_MAX,
  SCHEDULE_WEEKLY,
  WEEKDAY_LABELS,
} from '../../../../constants.js'

const ABOUT_LINE_RE = /^is /
const CUSTOMER_MESSAGE_ABOUT_RE = /is the last message of the customer\./

function fieldOf(type, key) {
  return fieldsOf(type).find(field => field.key === key)
}

beforeEach(() => {
  vi.clearAllMocks()
})

function waitName(value) {
  return FLOW_WAIT_TIMES.find(time => time.value === value).name
}

describe('BlockField', () => {
  it('writes text and inserts what earlier blocks give', async () => {
    const onChange = vi.fn()

    render(
      <BlockField
        field={fieldOf(FLOW_SLACK_MESSAGE_BLOCK, 'text')}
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
        field={fieldOf(FLOW_AGENT_BLOCK, 'prompt')}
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

    render(<BlockField field={fieldOf(FLOW_QUESTION_BLOCK, 'who')} values={{}} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByRole('textbox', { name: 'Who answers' }))
    await userEvent.paste('ana@example.com')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ who: 'ana@example.com' })
  })

  it('keeps an email still being typed out of the block and says so', async () => {
    const onChange = vi.fn()

    render(<BlockField field={fieldOf(FLOW_APPROVAL_BLOCK, 'who')} values={{}} data={[]} onChange={onChange} />)

    const who = screen.getByRole('textbox', { name: 'Who answers' })

    await userEvent.type(who, 'ana')

    expect(onChange).not.toHaveBeenCalled()
    expect(who).toHaveValue('ana')
    expect(who).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Not a whole email address yet, so it is not saved.')).toBeInTheDocument()

    await userEvent.paste('@reveni.com')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ who: 'ana@reveni.com' })
  })

  it('keeps a time zone still being typed out of the schedule and says which one it keeps', async () => {
    const onChange = vi.fn()

    render(
      <BlockField
        field={fieldOf(FLOW_SCHEDULE_BLOCK, 'timezone')}
        values={{ timezone: 'Europe/Madrid' }}
        data={[]}
        onChange={onChange}
      />
    )

    const timezone = screen.getByRole('textbox', { name: 'Time zone' })

    await userEvent.tripleClick(timezone)
    await userEvent.paste('America/New')

    expect(onChange).not.toHaveBeenCalled()
    expect(timezone).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Not a time zone yet, so it is not saved. It keeps “Europe/Madrid”.')).toBeInTheDocument()

    await userEvent.paste('_York')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ timezone: 'America/New_York' })
  })

  it('picks one option, with the first one picked until another is', async () => {
    const onChange = vi.fn()

    render(<BlockField field={fieldOf(FLOW_APPROVAL_BLOCK, 'wait')} values={{}} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: 'No limit' }))

    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual([
      waitName(FLOW_TIME_DAY),
      waitName(FLOW_TIME_HOUR),
      'No limit',
    ])
    expect(screen.getByRole('button', { name: waitName(FLOW_TIME_DAY) })).toHaveAttribute('aria-pressed', 'true')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ wait: FLOW_TIME_NONE })
    expect(screen.getByText('With no answer in time, it counts as a No.')).toBeInTheDocument()
  })

  it('looks at a field an earlier block gives, or says to join one first', async () => {
    const onChange = vi.fn()
    const field = fieldOf(FLOW_CONDITION_BLOCK, 'field')

    const { rerender } = render(<BlockField field={field} values={{}} data={['@triage.urgency']} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: '@triage.urgency' }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ field: '@triage.urgency' })

    rerender(<BlockField field={field} values={{}} data={[]} onChange={onChange} />)

    expect(screen.getByText('Join a block before this one to look at what it gives.')).toBeInTheDocument()
  })

  it('asks for the day only when the schedule is weekly or monthly', async () => {
    const onChange = vi.fn()
    const field = fieldOf(FLOW_SCHEDULE_BLOCK, 'day')

    const { rerender, container } = render(
      <BlockField field={field} values={{ repeats: SCHEDULE_DAILY }} data={[]} onChange={onChange} />
    )

    expect(container).toBeEmptyDOMElement()

    rerender(<BlockField field={field} values={{ repeats: SCHEDULE_WEEKLY, day: 1 }} data={[]} onChange={onChange} />)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Day' }), WEEKDAY_LABELS[5])

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenLastCalledWith({ repeats: SCHEDULE_WEEKLY, day: 5 })

    rerender(<BlockField field={field} values={{ repeats: SCHEDULE_MONTHLY }} data={[]} onChange={onChange} />)

    expect(screen.getAllByRole('option')).toHaveLength(SCHEDULE_MONTH_DAY_MAX)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Day' }), '15')

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith({ repeats: SCHEDULE_MONTHLY, day: 15 })
  })

  it('moves the day to the first one when the new cadence reads a day, even after a cadence without one', async () => {
    const onChange = vi.fn()
    const field = fieldOf(FLOW_SCHEDULE_BLOCK, 'repeats')

    const { rerender } = render(
      <BlockField field={field} values={{ repeats: SCHEDULE_MONTHLY, day: 28 }} data={[]} onChange={onChange} />
    )

    await userEvent.click(screen.getByRole('button', { name: FLOW_REPEATS[SCHEDULE_WEEKLY] }))

    rerender(<BlockField field={field} values={{ repeats: SCHEDULE_WEEKLY, day: 0 }} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: FLOW_REPEATS[SCHEDULE_MONTHLY] }))

    rerender(<BlockField field={field} values={{ repeats: SCHEDULE_DAILY, day: 3 }} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: FLOW_REPEATS[SCHEDULE_WEEKLY] }))

    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange).toHaveBeenNthCalledWith(1, { repeats: SCHEDULE_WEEKLY, day: FLOW_FIRST_DAY })
    expect(onChange).toHaveBeenNthCalledWith(2, { repeats: SCHEDULE_MONTHLY, day: FLOW_FIRST_DAY })
    expect(onChange).toHaveBeenNthCalledWith(3, { repeats: SCHEDULE_WEEKLY, day: FLOW_FIRST_DAY })
  })

  it('moves the day to the first one when it switches between a day of the week and a day of the month', async () => {
    const onChange = vi.fn()
    const field = fieldOf(FLOW_SCHEDULE_BLOCK, 'repeats')

    const { rerender } = render(
      <BlockField field={field} values={{ repeats: SCHEDULE_MONTHLY, day: 5 }} data={[]} onChange={onChange} />
    )

    await userEvent.click(screen.getByRole('button', { name: FLOW_REPEATS[SCHEDULE_WEEKLY] }))

    rerender(<BlockField field={field} values={{ repeats: SCHEDULE_WEEKLY, day: 3 }} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: FLOW_REPEATS[SCHEDULE_MONTHLY] }))

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenNthCalledWith(1, { repeats: SCHEDULE_WEEKLY, day: FLOW_FIRST_DAY })
    expect(onChange).toHaveBeenNthCalledWith(2, { repeats: SCHEDULE_MONTHLY, day: FLOW_FIRST_DAY })
  })

  it('leaves the day alone when the new cadence has none', async () => {
    const onChange = vi.fn()
    const field = fieldOf(FLOW_SCHEDULE_BLOCK, 'repeats')

    render(<BlockField field={field} values={{ repeats: SCHEDULE_WEEKLY, day: 0 }} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByRole('button', { name: FLOW_REPEATS[SCHEDULE_DAILY] }))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ repeats: SCHEDULE_DAILY, day: 0 })
  })

  it('sets the time a schedule runs at', async () => {
    const onChange = vi.fn()

    render(<BlockField field={fieldOf(FLOW_SCHEDULE_BLOCK, 'at')} values={{}} data={[]} onChange={onChange} />)

    await userEvent.click(screen.getByLabelText('At'))
    await userEvent.paste('09:30')

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ at: '09:30' })
  })

  it('picks the Shortcut team of a new story, and asks for the story only to comment on one', async () => {
    const onChange = vi.fn()
    const show = vi.fn()
    const picks = { lists: { team: { config: { teams: [{ id: 'team-1', name: 'Support' }] }, error: null } }, show }

    const { rerender } = render(
      <BlockField
        field={fieldOf(FLOW_SHORTCUT_STORY_BLOCK, 'team')}
        values={{}}
        data={[]}
        picks={picks}
        onChange={onChange}
      />
    )

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Team' }), 'Support')

    expect(show).toHaveBeenCalledTimes(1)
    expect(show).toHaveBeenCalledWith(FLOW_TEAM_FIELD)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ team: { id: 'team-1', title: 'Support' } })
    expect(screen.queryByRole('textbox', { name: 'Story' })).toBeNull()

    rerender(
      <BlockField
        field={fieldOf(FLOW_SHORTCUT_STORY_BLOCK, 'story')}
        values={{ how: FLOW_SHORTCUT_COMMENT }}
        data={[]}
        onChange={onChange}
      />
    )

    expect(screen.getByRole('textbox', { name: 'Story' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Team' })).toBeNull()
  })
})

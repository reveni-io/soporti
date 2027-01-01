import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useScheduleDrafts } from '../../hooks/useScheduleDrafts/useScheduleDrafts.js'
import RoutineEditor from './RoutineEditor.jsx'

const BOT = { id: 3, name: 'Ticket triager' }
const LEGAL = { id: 4, name: 'Legal', description: 'Answers the disputes.', avatarSeed: 'legal' }
const BOTS = [BOT, LEGAL]
const BOT_SKILLS = [
  { id: 1, name: 'ticket-triage', whenToUse: 'Sort the new tickets by urgency.', updatedAt: '2026-12-31T10:00:00Z' },
  { id: 2, name: 'refund-reply', whenToUse: 'Answer a refund request.', updatedAt: '2026-12-31T10:00:00Z' },
]

const ROUTINE = {
  id: 9,
  title: 'Queue review',
  instruction: 'Review the new tickets.',
  frequency: 'weekdays',
  hour: 17,
  minute: 0,
  weekday: null,
  monthDay: null,
  runDate: null,
  timezone: 'Europe/Madrid',
  paused: false,
  running: false,
  lastStatus: 'ok',
  lastError: null,
  lastRunAt: '2026-12-01T16:00:00Z',
  nextRunAt: '2026-12-03T16:00:00Z',
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function serveBotSkills(skills) {
  global.fetch = vi.fn(url => Promise.resolve(url.endsWith('/skills') ? respond({ skills }) : respond({ ok: true })))
}

function skillReads() {
  return global.fetch.mock.calls.filter(([url]) => url.endsWith('/skills')).map(([url]) => url)
}

function writes() {
  return global.fetch.mock.calls
    .filter(([url]) => !url.endsWith('/skills'))
    .map(([url, options]) => ({ url, method: options.method, body: options.body }))
}

function Harness({ routine = ROUTINE, bots = [], onChanged = vi.fn(), onDeleted = vi.fn() }) {
  const drafts = useScheduleDrafts()

  return (
    <MemoryRouter>
      <RoutineEditor
        token="tok"
        onLogout={vi.fn()}
        bot={BOT}
        bots={bots}
        routine={routine}
        drafts={drafts}
        onChanged={onChanged}
        onDeleted={onDeleted}
      />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-02T12:00:00Z') })
  global.fetch = vi.fn().mockResolvedValue(respond({ ok: true }))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('RoutineEditor', () => {
  it('shows the routine with a link to the chat of the bot', () => {
    render(<Harness />)

    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Queue review')
    expect(screen.getByRole('textbox', { name: 'Instruction' })).toHaveValue('Review the new tickets.')
    expect(screen.getByRole('heading', { name: 'What Ticket triager does when it runs' })).toBeInTheDocument()
    expect(screen.getByText(/Each run reads only this instruction and its last report/)).toBeInTheDocument()
    expect(screen.getByText(/Last run/)).toHaveTextContent('Last run Yesterday 17:00')
    expect(screen.getByRole('link', { name: 'Open the chat' })).toHaveAttribute('href', '/bots/3')
    expect(screen.getByRole('link', { name: 'Back to the routines' })).toHaveAttribute('href', '/bots/3/routines')
  })

  it('says when it has not run yet', () => {
    render(<Harness routine={{ ...ROUTINE, lastRunAt: null }} />)

    expect(screen.getByText('Not run yet')).toBeInTheDocument()
  })

  it('saves the edits with the time zone and reports the change', async () => {
    const onChanged = vi.fn()
    render(<Harness onChanged={onChanged} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Morning sweep' } })
    fireEvent.click(screen.getByRole('button', { name: 'Daily' }))
    fireEvent.change(screen.getByLabelText('At'), { target: { value: '08:30' } })
    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(writes()).toHaveLength(1)
    expect(writes()[0]).toMatchObject({ url: '/api/bots/3/routines/9', method: 'PUT' })
    expect(JSON.parse(writes()[0].body)).toEqual({
      title: 'Morning sweep',
      instruction: 'Review the new tickets.',
      input: null,
      frequency: 'daily',
      hour: 8,
      minute: 30,
      weekday: 1,
      monthDay: 1,
      timezone: 'Europe/Madrid',
      date: null,
    })
  })

  it('saves an input and titles the instruction after it', async () => {
    const onChanged = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChanged={onChanged} />)

    await user.click(screen.getByRole('button', { name: 'Gmail threads' }))
    await user.type(screen.getByRole('textbox', { name: 'Gmail search' }), 'label:legal')
    await user.click(screen.getByRole('button', { name: /Once with all of them/ }))

    expect(
      screen.getByRole('heading', { name: 'What Ticket triager does with all the new threads' })
    ).toBeInTheDocument()
    expect(screen.getByText('One run gets this prompt with every new thread attached under it.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Save changes/ }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(JSON.parse(writes()[0].body).input).toEqual({ source: 'gmail', mode: 'all', query: 'label:legal' })
  })

  it('mentions another bot in the instruction as plain text, never the bot that owns the routine', async () => {
    const onChanged = vi.fn()
    const user = userEvent.setup()
    render(<Harness bots={BOTS} onChanged={onChanged} />)

    const instruction = screen.getByRole('textbox', { name: 'Instruction' })
    await user.type(instruction, ' Send the urgent ones to @')
    const menu = screen.getByRole('listbox', { name: 'Bots to mention' })
    expect(
      within(menu)
        .getAllByRole('option')
        .map(option => option.textContent)
    ).toEqual(['@LegalAnswers the disputes.'])

    await user.keyboard('{Enter}')
    expect(instruction).toHaveValue('Review the new tickets. Send the urgent ones to @Legal ')
    expect(screen.queryByRole('listbox', { name: 'Bots to mention' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Save changes/ }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(JSON.parse(writes()[0].body)).toMatchObject({
      instruction: 'Review the new tickets. Send the urgent ones to @Legal',
    })
  })

  it('closes the mention menu with Escape without leaving full screen, and on blur', async () => {
    const user = userEvent.setup()
    render(<Harness bots={BOTS} />)

    await user.click(screen.getByRole('button', { name: 'Open the instruction full screen' }))
    const instruction = screen.getByRole('textbox', { name: 'Instruction' })
    await user.type(instruction, ' @')
    expect(screen.getByRole('listbox', { name: 'Bots to mention' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox', { name: 'Bots to mention' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exit full screen' })).toBeInTheDocument()

    await user.type(instruction, 'l')
    expect(screen.getByRole('listbox', { name: 'Bots to mention' })).toBeInTheDocument()
    await user.click(screen.getByRole('textbox', { name: 'Title' }))
    expect(screen.queryByRole('listbox', { name: 'Bots to mention' })).not.toBeInTheDocument()
  })

  describe('naming a skill of the bot with /', () => {
    it('lists the skills of the bot and writes the picked one as /name in the instruction', async () => {
      serveBotSkills(BOT_SKILLS)
      const onChanged = vi.fn()
      const user = userEvent.setup()
      render(<Harness onChanged={onChanged} />)
      await waitFor(() => expect(skillReads()).toEqual(['/api/bots/3/skills']))

      const instruction = screen.getByRole('textbox', { name: 'Instruction' })

      await user.type(instruction, ' Sort them with /')
      const menu = await screen.findByRole('listbox', { name: 'Skills' })
      expect(within(menu).getByRole('group')).not.toHaveAccessibleName()
      expect(
        within(menu)
          .getAllByRole('option')
          .map(option => option.textContent)
      ).toEqual(['/ticket-triageSort the new tickets by urgency.', '/refund-replyAnswer a refund request.'])

      await user.keyboard('{Enter}')
      expect(instruction).toHaveValue('Review the new tickets. Sort them with /ticket-triage ')
      expect(screen.queryByRole('listbox', { name: 'Skills' })).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: /Save changes/ }))

      await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
      expect(writes()).toHaveLength(1)
      expect(JSON.parse(writes()[0].body)).toMatchObject({
        instruction: 'Review the new tickets. Sort them with /ticket-triage',
      })
    })

    it('never opens the skills and the bots to mention at once, and closes on Escape and on blur', async () => {
      serveBotSkills(BOT_SKILLS)
      const user = userEvent.setup()
      render(<Harness bots={BOTS} />)
      await waitFor(() => expect(skillReads()).toEqual(['/api/bots/3/skills']))

      const instruction = screen.getByRole('textbox', { name: 'Instruction' })

      await user.type(instruction, ' /re')
      expect(await screen.findByRole('listbox', { name: 'Skills' })).toBeInTheDocument()
      expect(screen.queryByRole('listbox', { name: 'Bots to mention' })).not.toBeInTheDocument()

      await user.keyboard('{Escape}')
      expect(screen.queryByRole('listbox', { name: 'Skills' })).not.toBeInTheDocument()

      await user.type(instruction, 'fund to @')
      expect(screen.getByRole('listbox', { name: 'Bots to mention' })).toBeInTheDocument()
      expect(screen.queryByRole('listbox', { name: 'Skills' })).not.toBeInTheDocument()
      await user.keyboard('{Enter}')
      expect(instruction).toHaveValue('Review the new tickets. /refund to @Legal ')

      await user.type(instruction, '/')
      expect(screen.getByRole('listbox', { name: 'Skills' })).toBeInTheDocument()
      await user.click(screen.getByRole('textbox', { name: 'Title' }))
      expect(screen.queryByRole('listbox', { name: 'Skills' })).not.toBeInTheDocument()
    })

    it('offers nothing for a slash inside a path or a link', async () => {
      serveBotSkills(BOT_SKILLS)
      const user = userEvent.setup()
      render(<Harness />)
      await waitFor(() => expect(skillReads()).toEqual(['/api/bots/3/skills']))

      await user.type(screen.getByRole('textbox', { name: 'Instruction' }), ' Check https://status.example.com/')

      expect(screen.queryByRole('listbox', { name: 'Skills' })).not.toBeInTheDocument()
    })
  })

  it('maps the day of a one-off routine to its date', async () => {
    const onChanged = vi.fn()
    render(<Harness routine={{ ...ROUTINE, frequency: 'once', runDate: '2026-12-10' }} onChanged={onChanged} />)

    fireEvent.change(screen.getByLabelText('On'), { target: { value: '2026-12-12' } })
    fireEvent.click(screen.getByRole('button', { name: /Save changes/ }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(JSON.parse(writes()[0].body)).toMatchObject({ frequency: 'once', date: '2026-12-12' })
  })

  it('blocks saving and shows the problem in the bar', () => {
    render(<Harness />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: '' } })

    expect(screen.getByText('Give the routine a title.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Save changes/ })).toBeDisabled()
    expect(writes()).toHaveLength(0)
  })

  it('discards the changes', () => {
    render(<Harness />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Other' } })
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))

    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Queue review')
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
  })

  it('saves first and then runs when there are unsaved changes', async () => {
    render(<Harness />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Other' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save and run' }))

    await waitFor(() => expect(writes()).toHaveLength(2))
    expect(writes().map(({ method, url }) => `${method} ${url}`)).toEqual([
      'PUT /api/bots/3/routines/9',
      'POST /api/bots/3/routines/9/run',
    ])
  })

  it('runs it now when nothing changed', async () => {
    render(<Harness />)

    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))

    await waitFor(() => expect(writes()).toHaveLength(1))
    expect(writes()[0]).toMatchObject({ url: '/api/bots/3/routines/9/run', method: 'POST' })
  })

  it('shows why a run could not start', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'The model is not configured.' }, 422))
    render(<Harness />)

    fireEvent.click(screen.getByRole('button', { name: 'Run now' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The model is not configured.')
  })

  it('pauses it with the Active switch', async () => {
    const onChanged = vi.fn()
    render(<Harness onChanged={onChanged} />)

    fireEvent.click(screen.getByRole('switch', { name: 'Active' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(writes()[0]).toMatchObject({ url: '/api/bots/3/routines/9', method: 'PATCH' })
    expect(JSON.parse(writes()[0].body)).toEqual({ paused: true })
  })

  it('deletes it after confirming and tells it was deleted', async () => {
    const onDeleted = vi.fn()
    render(<Harness onDeleted={onDeleted} />)

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByRole('group', { name: 'Delete this routine?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1))
    expect(writes()).toHaveLength(1)
    expect(writes()[0]).toMatchObject({ url: '/api/bots/3/routines/9', method: 'DELETE' })
  })

  it('saves with the keyboard shortcut', async () => {
    const onChanged = vi.fn()
    render(<Harness onChanged={onChanged} />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Other' } })
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(writes()[0].method).toBe('PUT')
  })

  it('shows what failed, why, and runs again on request', async () => {
    const failing = { ...ROUTINE, lastStatus: 'error', lastError: 'The Zendesk token expired.' }
    render(<Harness routine={failing} />)

    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent(
      'Needs attention. The last run failed Yesterday 17:00. It will try again Tomorrow 17:00.'
    )
    expect(alert).toHaveTextContent('The Zendesk token expired.')

    await userEvent
      .setup({ advanceTimers: vi.advanceTimersByTime })
      .click(screen.getByRole('button', { name: 'Run again' }))

    await waitFor(() => expect(writes()).toHaveLength(1))
    expect(writes()[0]).toMatchObject({ url: '/api/bots/3/routines/9/run', method: 'POST' })
  })

  it('says it will not try again when the failing routine is paused', () => {
    render(<Harness routine={{ ...ROUTINE, paused: true, lastStatus: 'error' }} />)

    expect(screen.getByRole('alert')).toHaveTextContent('It is paused, so it will not try again.')
  })

  it('does not show the failure while it is running again, and says it is running', () => {
    render(<Harness routine={{ ...ROUTINE, lastStatus: 'error', running: true }} />)

    expect(screen.queryByText(/Needs attention/)).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Running now. Ticket triager posts the report in its chat when it finishes, so you can leave this page.'
    )
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useScheduleDrafts } from '../../hooks/useScheduleDrafts/useScheduleDrafts.js'
import ScheduleEditor from './ScheduleEditor.jsx'

const SCHEDULE = {
  id: 4,
  title: 'Failed payments digest',
  question: 'Which payments failed in the last 24 hours?',
  sources: ['yolo'],
  profile: 'support',
  frequency: 'daily',
  hour: 9,
  minute: 0,
  weekday: null,
  monthDay: null,
  timezone: 'Europe/Madrid',
  paused: false,
  sharedCount: 0,
  isOwner: true,
  ownerName: 'Ada',
  running: false,
  lastStatus: 'ok',
  lastError: null,
  lastRunAt: '2026-12-02T08:00:00Z',
  nextRunAt: '2026-12-03T08:00:00Z',
}

const RUNS = [{ id: 'run-2', excerpt: '12 merchants had failed payments.', createdAt: '2026-12-02T08:00:00Z' }]
const REPOS = { repos: [], loading: false, error: null }
const PEOPLE = [{ id: 9, name: 'Bea', email: 'bea@x.io' }]

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function requestsTo(method) {
  return global.fetch.mock.calls
    .filter(([, options]) => options.method === method)
    .map(([url, options]) => ({ url, body: options.body ? JSON.parse(options.body) : undefined }))
}

function EditorHarness({ schedule, isJustCreated, onChanged, onDeleted, onOpenConversation }) {
  const drafts = useScheduleDrafts()

  return (
    <MemoryRouter>
      <ScheduleEditor
        token="tok"
        onLogout={vi.fn()}
        schedule={schedule}
        drafts={drafts}
        integrations={[]}
        repos={REPOS}
        isJustCreated={isJustCreated}
        onChanged={onChanged}
        onDeleted={onDeleted}
        onOpenConversation={onOpenConversation}
      />
    </MemoryRouter>
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
  global.fetch = vi.fn(async url => {
    if (url.endsWith('/runs')) return respond({ runs: RUNS })
    if (url.endsWith('/sharing')) return respond({ people: PEOPLE, sharedWith: [] })
    return respond({ schedule: SCHEDULE })
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ScheduleEditor', () => {
  it('shows the last run in the schedule timezone and opens its answer', async () => {
    const onOpenConversation = vi.fn()
    render(
      <EditorHarness
        schedule={SCHEDULE}
        isJustCreated={false}
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={onOpenConversation}
      />
    )

    expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Failed payments digest')
    expect(screen.getByText('Last run Today 09:00')).toBeInTheDocument()
    expect(await screen.findByText('12 merchants had failed payments.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Open the last answer' }))

    expect(onOpenConversation).toHaveBeenCalledTimes(1)
    expect(onOpenConversation).toHaveBeenCalledWith('run-2')
  })

  it('tells the owner each run is a conversation in their sidebar', async () => {
    render(
      <EditorHarness
        schedule={SCHEDULE}
        isJustCreated={false}
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )

    expect(await screen.findByText('each one is a conversation in your sidebar')).toBeInTheDocument()
  })

  it('opens the sharing of the scheduled query from the topbar', async () => {
    render(
      <EditorHarness
        schedule={SCHEDULE}
        isJustCreated={false}
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Share' }))

    expect(screen.getByRole('dialog', { name: 'Share scheduled query' })).toBeInTheDocument()
    expect(await screen.findByRole('checkbox', { name: /Bea/ })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog', { name: 'Share scheduled query' })).toBeNull()
  })

  it('says with how many people the scheduled query is shared', () => {
    const { rerender } = render(
      <EditorHarness
        schedule={SCHEDULE}
        isJustCreated={false}
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )
    expect(screen.queryByText(/^Shared with/)).toBeNull()

    rerender(
      <EditorHarness
        schedule={{ ...SCHEDULE, sharedCount: 1 }}
        isJustCreated={false}
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )
    expect(screen.getByText('Shared with 1 person')).toBeInTheDocument()

    rerender(
      <EditorHarness
        schedule={{ ...SCHEDULE, sharedCount: 3 }}
        isJustCreated={false}
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )
    expect(screen.getByText('Shared with 3 people')).toBeInTheDocument()
  })

  it('saves an edited question from the unsaved bar', async () => {
    const onChanged = vi.fn()
    render(
      <EditorHarness
        schedule={SCHEDULE}
        isJustCreated={false}
        onChanged={onChanged}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )

    await userEvent.type(screen.getByRole('textbox', { name: 'Question' }), ' Group them by merchant.')

    expect(screen.getByText('Unsaved changes')).toBeInTheDocument()
    expect(screen.getByText('The next run still uses the saved version.')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Save changes/ }))

    await waitFor(() => expect(screen.getByText('Saved')).toBeInTheDocument())
    expect(requestsTo('PUT')).toEqual([
      {
        url: expect.stringContaining('/api/schedules/4'),
        body: expect.objectContaining({
          question: 'Which payments failed in the last 24 hours? Group them by merchant.',
        }),
      },
    ])
    expect(onChanged).toHaveBeenCalledTimes(1)
  })

  it('titles the prompt after the input and saves the input with the schedule', async () => {
    render(
      <EditorHarness
        schedule={SCHEDULE}
        isJustCreated={false}
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )

    expect(screen.getByRole('heading', { name: 'What Soporti asks itself' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Gmail threads' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Gmail search' }), ' label:legal ')

    expect(screen.getByRole('heading', { name: 'What Soporti does with each thread' })).toBeInTheDocument()
    expect(screen.getByText(/Each run gets this prompt with one thread attached under it/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Save changes/ }))

    await waitFor(() => expect(screen.getByText('Saved')).toBeInTheDocument())
    expect(requestsTo('PUT')[0].body.input).toEqual({ source: 'gmail', mode: 'each', query: 'label:legal' })
  })

  it('asks for the zendesk source when the input reads zendesk tickets', () => {
    const input = {
      source: 'zendesk',
      mode: 'all',
      views: [{ id: '360001', title: 'Legal' }],
      statuses: ['open'],
      includeOtherTickets: false,
    }
    render(
      <EditorHarness
        schedule={{ ...SCHEDULE, sources: ['integration:notion'], input }}
        isJustCreated={false}
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )

    expect(screen.getByRole('heading', { name: 'What Soporti does with all the new tickets' })).toBeInTheDocument()
    expect(
      screen.getByText('Pick Zendesk under Sources too, so Soporti can act on the tickets and not only read them.')
    ).toBeInTheDocument()
  })

  it('discards the unsaved changes', async () => {
    render(
      <EditorHarness
        schedule={SCHEDULE}
        isJustCreated={false}
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )

    const name = screen.getByRole('textbox', { name: 'Name' })
    await userEvent.clear(name)
    await userEvent.type(name, 'Payments')
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))

    expect(name).toHaveValue('Failed payments digest')
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument()
    expect(requestsTo('PUT')).toEqual([])
  })

  it('explains a failed run and runs it again', async () => {
    const onChanged = vi.fn()
    const failing = { ...SCHEDULE, lastStatus: 'error', lastError: 'Zendesk returned 401.' }
    render(
      <EditorHarness
        schedule={failing}
        isJustCreated={false}
        onChanged={onChanged}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )

    const notice = screen.getByRole('alert')
    expect(notice).toHaveTextContent(
      'Needs attention. The last run failed Today 09:00. It will try again Tomorrow 09:00.'
    )
    expect(notice).toHaveTextContent('Zendesk returned 401.')

    await userEvent.click(screen.getByRole('button', { name: 'Run again' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(requestsTo('POST')).toEqual([{ url: expect.stringContaining('/api/schedules/4/run'), body: undefined }])
  })

  it('says a paused query will not retry after a failure', () => {
    render(
      <EditorHarness
        schedule={{ ...SCHEDULE, paused: true, lastStatus: 'error' }}
        isJustCreated={false}
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent('It is paused, so it will not try again.')
  })

  it('welcomes a query that was just created and offers to try it', async () => {
    render(
      <EditorHarness
        schedule={{ ...SCHEDULE, lastRunAt: null }}
        isJustCreated
        onChanged={vi.fn()}
        onDeleted={vi.fn()}
        onOpenConversation={vi.fn()}
      />
    )

    expect(screen.getByText(/is scheduled\. First run Tomorrow 09:00\./)).toBeInTheDocument()
    expect(screen.getByText('Not run yet')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Run it now to try it' }))

    await waitFor(() => expect(requestsTo('POST')).toHaveLength(1))
  })
})

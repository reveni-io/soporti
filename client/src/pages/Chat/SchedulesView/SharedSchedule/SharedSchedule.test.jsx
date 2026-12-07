import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import SharedSchedule from './SharedSchedule.jsx'

const SCHEDULE = {
  id: 4,
  title: 'Failed payments digest',
  question: 'Which payments failed in the last 24 hours?\nGroup them by merchant.',
  sources: ['yolo', 'integration:notion'],
  profile: 'tech',
  frequency: 'daily',
  hour: 9,
  minute: 0,
  weekday: null,
  monthDay: null,
  timezone: 'Europe/Madrid',
  paused: false,
  sharedCount: 1,
  isOwner: false,
  ownerName: 'Ana',
  running: false,
  lastStatus: 'ok',
  lastError: null,
  lastRunAt: '2026-12-02T08:00:00Z',
  nextRunAt: '2026-12-03T08:00:00Z',
}

const INTEGRATIONS = [{ id: 'notion', name: 'Notion', connected: true }]
const RUNS = [{ id: 'run-2', excerpt: '12 merchants had failed payments.', createdAt: '2026-12-02T08:00:00Z' }]
const MESSAGES = [
  { role: 'user', content: 'Which payments failed in the last 24 hours?' },
  { role: 'assistant', parts: [{ type: 'text', content: 'Twelve merchants, mostly cards.' }] },
]

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function requestsTo(method) {
  return global.fetch.mock.calls
    .filter(([, options]) => options.method === method)
    .map(([url, options]) => ({ url, body: options.body ? JSON.parse(options.body) : undefined }))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
  global.fetch = vi.fn(async url => {
    if (url.endsWith('/runs')) return respond({ runs: RUNS })
    if (url.endsWith('/runs/run-2')) return respond({ messages: MESSAGES })
    if (url.endsWith('/run')) return respond({ running: true }, 202)
    return respond({ schedule: SCHEDULE })
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('SharedSchedule', () => {
  it('shows the configuration of a query shared by a teammate, read-only', async () => {
    render(
      <MemoryRouter>
        <SharedSchedule
          token="tok"
          onLogout={vi.fn()}
          schedule={SCHEDULE}
          integrations={INTEGRATIONS}
          onChanged={vi.fn()}
        />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Failed payments digest' })).toBeInTheDocument()
    expect(screen.getByText('Shared by Ana')).toBeInTheDocument()
    expect(
      screen.getByText('Only Ana can change or delete it. You can pause it, run it now and read every answer.')
    ).toBeInTheDocument()
    expect(screen.getByText(/Group them by merchant\./)).toBeInTheDocument()
    expect(screen.getByText('Daily at 09:00, Madrid time.')).toBeInTheDocument()
    const chips = within(screen.getByRole('list', { name: 'Selected sources' })).getAllByRole('listitem')
    expect(chips.map(chip => chip.textContent)).toEqual(['YOLO · the agent picks', 'Notion'])
    expect(screen.getByText('Tech')).toBeInTheDocument()
    expect(await screen.findByText("the answers land in Ana's chat")).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Change sources|Remove/ })).toBeNull()
  })

  it('pauses the shared query and reloads the list', async () => {
    const onChanged = vi.fn()
    render(
      <MemoryRouter>
        <SharedSchedule
          token="tok"
          onLogout={vi.fn()}
          schedule={SCHEDULE}
          integrations={INTEGRATIONS}
          onChanged={onChanged}
        />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('switch', { name: 'Active' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(requestsTo('PATCH')).toEqual([{ url: '/api/schedules/4', body: { paused: true } }])
  })

  it('runs the shared query now', async () => {
    const onChanged = vi.fn()
    render(
      <MemoryRouter>
        <SharedSchedule
          token="tok"
          onLogout={vi.fn()}
          schedule={SCHEDULE}
          integrations={INTEGRATIONS}
          onChanged={onChanged}
        />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Run now' }))

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1))
    expect(requestsTo('POST')).toEqual([{ url: '/api/schedules/4/run', body: undefined }])
  })

  it('says why the last run failed', () => {
    const { rerender } = render(
      <MemoryRouter>
        <SharedSchedule
          token="tok"
          onLogout={vi.fn()}
          schedule={{ ...SCHEDULE, lastStatus: 'error', lastError: 'Notion is not connected.' }}
          integrations={INTEGRATIONS}
          onChanged={vi.fn()}
        />
      </MemoryRouter>
    )
    expect(screen.getByRole('alert')).toHaveTextContent('The last run failed: Notion is not connected.')

    rerender(
      <MemoryRouter>
        <SharedSchedule
          token="tok"
          onLogout={vi.fn()}
          schedule={{ ...SCHEDULE, lastStatus: 'error', lastError: null }}
          integrations={INTEGRATIONS}
          onChanged={vi.fn()}
        />
      </MemoryRouter>
    )
    expect(screen.getByRole('alert')).toHaveTextContent('The last run failed.')
  })

  it('shows the action that failed', async () => {
    global.fetch = vi.fn(async (url, options) => {
      if (url.endsWith('/runs')) return respond({ runs: RUNS })
      if (options.method === 'POST') return respond({ error: 'This scheduled query is already running.' }, 409)
      return respond({ schedule: SCHEDULE })
    })
    render(
      <MemoryRouter>
        <SharedSchedule
          token="tok"
          onLogout={vi.fn()}
          schedule={SCHEDULE}
          integrations={INTEGRATIONS}
          onChanged={vi.fn()}
        />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Run now' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('This scheduled query is already running.')
  })

  it('opens the answer of a run inside the page and closes it', async () => {
    render(
      <MemoryRouter>
        <SharedSchedule
          token="tok"
          onLogout={vi.fn()}
          schedule={SCHEDULE}
          integrations={INTEGRATIONS}
          onChanged={vi.fn()}
        />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: /12 merchants/ }))

    const dialog = screen.getByRole('dialog', { name: 'Answer · Today 09:00' })
    expect(await within(dialog).findByText('Twelve merchants, mostly cards.')).toBeInTheDocument()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }))

    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

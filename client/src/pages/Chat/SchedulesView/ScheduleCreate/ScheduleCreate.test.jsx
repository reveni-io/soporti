import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { useScheduleDrafts } from '../../hooks/useScheduleDrafts/useScheduleDrafts.js'
import ScheduleCreate from './ScheduleCreate.jsx'

const DEFAULTS = { sources: ['yolo'], profile: 'tech' }
const REPOS = { repos: [], loading: false, error: null }
const CREATED = { id: 9, title: 'New checkout errors' }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function CreateHarness({ onCreated, onCancel }) {
  const drafts = useScheduleDrafts()

  return (
    <MemoryRouter>
      <ScheduleCreate
        token="tok"
        onLogout={vi.fn()}
        drafts={drafts}
        defaults={DEFAULTS}
        integrations={[]}
        repos={REPOS}
        onCreated={onCreated}
        onCancel={onCancel}
      />
    </MemoryRouter>
  )
}

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue(respond({ schedule: CREATED }, 201))
})

describe('ScheduleCreate', () => {
  it('creates a scheduled query from an example', async () => {
    const onCreated = vi.fn()
    render(<CreateHarness onCreated={onCreated} onCancel={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: /New checkout errors/ }))

    expect(screen.getByRole('textbox', { name: 'Name (optional)' })).toHaveValue('New checkout errors')
    expect(screen.getByRole('textbox', { name: 'Question' }).value).toMatch(/^Check Sentry for new unresolved issues/)
    expect(screen.getByText('“New checkout errors”')).toBeInTheDocument()
    expect(screen.getByText(/^Hourly at :15\. First run /)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Create scheduled query' }))

    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1))
    expect(onCreated).toHaveBeenCalledWith(CREATED)
    expect(global.fetch).toHaveBeenCalledTimes(1)
    const [url, options] = global.fetch.mock.calls[0]
    expect(url).toContain('/api/schedules')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toMatchObject({
      title: 'New checkout errors',
      frequency: 'hourly',
      minute: 15,
      sources: ['yolo'],
      profile: 'tech',
    })
  })

  it('asks for the question before it can be created', async () => {
    render(<CreateHarness onCreated={vi.fn()} onCancel={vi.fn()} />)

    expect(screen.getByText('Your scheduled query')).toBeInTheDocument()
    expect(screen.getByText('Write the question first.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create scheduled query' })).toBeDisabled()

    await userEvent.type(screen.getByRole('textbox', { name: 'Question' }), 'Which pull requests are stale?')

    expect(screen.getByRole('button', { name: 'Create scheduled query' })).toBeEnabled()
    expect(screen.getByText(/^Daily at 09:00\. First run /)).toBeInTheDocument()
  })

  it('shows why the scheduled query could not be created', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'You already have 20 scheduled queries.' }, 409))
    const onCreated = vi.fn()
    render(<CreateHarness onCreated={onCreated} onCancel={vi.fn()} />)

    await userEvent.type(screen.getByRole('textbox', { name: 'Question' }), 'Which pull requests are stale?')
    await userEvent.click(screen.getByRole('button', { name: 'Create scheduled query' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('You already have 20 scheduled queries.')
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('cancels without creating anything', async () => {
    const onCancel = vi.fn()
    render(<CreateHarness onCreated={vi.fn()} onCancel={onCancel} />)

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(global.fetch).not.toHaveBeenCalled()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import RunNow from './RunNow.jsx'
import { FLOW_RUN_RUNNING, FLOW_SCHEDULE_BLOCK, FLOW_ZENDESK_TICKETS_BLOCK } from '../../../../constants.js'

const RUNS_URL_RE = /\/api\/flows\/3\/runs$/
const SCHEDULED_RUNS_URL_RE = /\/api\/flows\/4\/runs$/

const AUTHORIZATION = 'Bearer tok'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('RunNow', () => {
  it('runs a flow that starts with Zendesk on the ticket given', async () => {
    const zendeskFlow = { id: 3, graph: { blocks: [{ id: 'a', type: FLOW_ZENDESK_TICKETS_BLOCK }] } }
    const onStarted = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ run: { id: 7, status: FLOW_RUN_RUNNING } }, 202))

    render(<RunNow flow={zendeskFlow} token="tok" onStarted={onStarted} />)

    expect(screen.getByRole('button', { name: 'Run now' })).toBeDisabled()

    await userEvent.type(screen.getByRole('textbox', { name: 'Zendesk ticket' }), ' 48213 ')
    await userEvent.click(screen.getByRole('button', { name: 'Run now' }))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(RUNS_URL_RE)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe(AUTHORIZATION)
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ ticket: '48213' })
    expect(onStarted).toHaveBeenCalledTimes(1)
    expect(onStarted).toHaveBeenCalledWith({ id: 7, status: FLOW_RUN_RUNNING })
    expect(screen.getByRole('textbox', { name: 'Zendesk ticket' })).toHaveValue('')
  })

  it('runs a scheduled flow without asking for a ticket, and says why it could not', async () => {
    const scheduledFlow = { id: 4, graph: { blocks: [{ id: 'a', type: FLOW_SCHEDULE_BLOCK }] } }

    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Fill in "At" in "Every Friday".' }, 422))

    render(<RunNow flow={scheduledFlow} token="tok" onStarted={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Run now' }))

    expect(screen.queryByRole('textbox', { name: 'Zendesk ticket' })).toBeNull()
    expect(await screen.findByText('Fill in "At" in "Every Friday".')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(SCHEDULED_RUNS_URL_RE), {
      method: 'POST',
      headers: { Authorization: AUTHORIZATION, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket: '' }),
    })
  })

  it('logs out when the session is gone, without an error or a run', async () => {
    const scheduledFlow = { id: 4, graph: { blocks: [{ id: 'a', type: FLOW_SCHEDULE_BLOCK }] } }
    const onLogout = vi.fn()
    const onStarted = vi.fn()

    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Unauthorized' }, 401))

    render(<RunNow flow={scheduledFlow} token="tok" onLogout={onLogout} onStarted={onStarted} />)

    await userEvent.click(screen.getByRole('button', { name: 'Run now' }))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
    expect(onStarted).not.toHaveBeenCalled()
    expect(screen.queryByText('Unauthorized')).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(SCHEDULED_RUNS_URL_RE)
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe(AUTHORIZATION)
  })
})

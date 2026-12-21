import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import FlowList from './FlowList.jsx'

const FLOW = {
  id: 3,
  name: 'Urgent tickets to Slack',
  enabled: true,
  graph: { blocks: [{ id: 'a', type: 'zendesk_tickets', values: { view: { id: '1', title: 'Support inbox' } } }] },
}

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const path = new URL(url, 'http://localhost').pathname
    return Promise.resolve(routes[`${options.method ?? 'GET'} ${path}`] ?? respond({}, 404))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('FlowList', () => {
  it('lists the flows with what starts them and whether they are on', async () => {
    mockApi({ 'GET /api/flows': respond({ flows: [FLOW, { ...FLOW, id: 4, name: 'Release notes', enabled: false }] }) })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Flows' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'Urgent tickets to Slack' })).toHaveAttribute('href', '/flows/3')
    expect(screen.getAllByText('Zendesk, Support inbox')).toHaveLength(2)
    expect(screen.getByText('On')).toBeInTheDocument()
    expect(screen.getByText('Off')).toBeInTheDocument()
  })

  it('says when there are no flows yet, and when they cannot be loaded', async () => {
    mockApi({ 'GET /api/flows': respond({ flows: [] }) })
    const { unmount } = render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    expect(await screen.findByText('No flows yet. Start one with “New flow”.')).toBeInTheDocument()
    unmount()

    mockApi({ 'GET /api/flows': respond({ error: 'Failed to load your flows.' }, 500) })
    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    expect(await screen.findByText('Failed to load your flows.')).toBeInTheDocument()
  })

  it('creates a flow and opens it', async () => {
    mockApi({
      'GET /api/flows': respond({ flows: [] }),
      'POST /api/flows': respond({ flow: { ...FLOW, id: 9 } }, 201),
    })

    render(
      <MemoryRouter initialEntries={['/flows']}>
        <Routes>
          <Route path="/flows" element={<FlowList token="tok" onLogout={vi.fn()} />} />
          <Route path="/flows/:flowId" element={<p>Editor open</p>} />
        </Routes>
      </MemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'New flow' }))

    expect(await screen.findByText('Editor open')).toBeInTheDocument()
    const created = global.fetch.mock.calls.find(([, options]) => options?.method === 'POST')
    expect(JSON.parse(created[1].body)).toEqual({ name: 'New flow', graph: { blocks: [], lines: [] } })
  })

  it('says why a flow could not be created, and logs out when the session is gone', async () => {
    const onLogout = vi.fn()
    mockApi({ 'GET /api/flows': respond({ flows: [] }), 'POST /api/flows': respond({ error: 'Failed.' }, 500) })

    render(
      <MemoryRouter>
        <FlowList token="tok" onLogout={onLogout} />
      </MemoryRouter>
    )
    await userEvent.click(screen.getByRole('button', { name: 'New flow' }))
    expect(await screen.findByText('Failed.')).toBeInTheDocument()

    mockApi({ 'POST /api/flows': respond({ error: 'Unauthorized' }, 401) })
    await userEvent.click(screen.getByRole('button', { name: 'New flow' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })
})

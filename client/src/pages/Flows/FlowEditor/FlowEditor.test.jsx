import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import FlowEditor from './FlowEditor.jsx'

const FLOW = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const path = new URL(url, 'http://localhost').pathname
    const response = routes[`${options.method ?? 'GET'} ${path}`]
    return Promise.resolve(typeof response === 'function' ? response(options) : (response ?? respond({}, 404)))
  })
}

function callsTo(method) {
  return global.fetch.mock.calls.filter(([, options]) => options?.method === method)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('FlowEditor', () => {
  it('shows the flow and saves a new name on its own', async () => {
    mockApi({
      'GET /api/flows/3': respond({ flow: FLOW }),
      'PUT /api/flows/3': options => respond({ flow: { ...FLOW, ...JSON.parse(options.body) } }),
    })

    render(
      <MemoryRouter>
        <FlowEditor flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    const name = await screen.findByRole('textbox', { name: 'Flow name' })
    await userEvent.type(name, ' to Slack')

    expect(screen.getByRole('link', { name: 'Back to flows' })).toHaveAttribute('href', '/flows')
    expect(screen.getByRole('status')).toHaveTextContent('Saving…')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))
    expect(JSON.parse(callsTo('PUT').at(-1)[1].body)).toEqual({ name: 'Urgent tickets to Slack', graph: FLOW.graph })
  })

  it('turns the flow on, and says why it cannot be turned on', async () => {
    mockApi({
      'GET /api/flows/3': respond({ flow: FLOW }),
      'PATCH /api/flows/3': respond({ flow: { ...FLOW, enabled: true } }),
    })

    render(
      <MemoryRouter>
        <FlowEditor flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    await userEvent.click(await screen.findByRole('switch', { name: 'Off' }))

    expect(await screen.findByRole('switch', { name: 'On' })).toHaveAttribute('aria-checked', 'true')
    expect(JSON.parse(callsTo('PATCH')[0][1].body)).toEqual({ enabled: true })

    mockApi({ 'PATCH /api/flows/3': respond({ error: 'Add a block that starts the flow.' }, 422) })
    await userEvent.click(screen.getByRole('switch', { name: 'On' }))
    expect(await screen.findByText('Add a block that starts the flow.')).toBeInTheDocument()
  })

  it('logs out when the session is gone while turning it on', async () => {
    const onLogout = vi.fn()
    mockApi({ 'GET /api/flows/3': respond({ flow: FLOW }), 'PATCH /api/flows/3': respond({}, 401) })

    render(
      <MemoryRouter>
        <FlowEditor flowId={3} token="tok" onLogout={onLogout} />
      </MemoryRouter>
    )
    await userEvent.click(await screen.findByRole('switch', { name: 'Off' }))

    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('says when the flow cannot be loaded', async () => {
    mockApi({ 'GET /api/flows/3': respond({ error: 'Flow not found.' }, 404) })

    render(
      <MemoryRouter>
        <FlowEditor flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByText('Loading...')).toBeInTheDocument()
    expect(await screen.findByText('Flow not found.')).toBeInTheDocument()
  })
})

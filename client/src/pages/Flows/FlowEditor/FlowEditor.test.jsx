import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FlowEditor from './FlowEditor.jsx'

const FLOW_PATH = '/api/flows/3'
const FLOWS_PATH = '/api/flows'
const INTEGRATIONS_PATH = '/api/integrations'

vi.mock('@xyflow/react', async importOriginal => {
  return {
    ...(await importOriginal()),
    ReactFlow: function ReactFlow() {
      return <div />
    },
  }
})

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('FlowEditor', () => {
  it('loads the flow and opens it to edit', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

    global.fetch = vi.fn().mockResolvedValue(respond({ flow }))

    render(
      <MemoryRouter>
        <FlowEditor flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByText('Loading...')).toBeInTheDocument()
    expect(await screen.findByRole('textbox', { name: 'Flow name' })).toHaveValue('Urgent tickets')
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(3))
    expect(global.fetch.mock.calls.map(([url]) => new URL(url, 'http://localhost').pathname)).toEqual([
      FLOW_PATH,
      FLOWS_PATH,
      INTEGRATIONS_PATH,
    ])
  })

  it('says when the flow cannot be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Flow not found.' }, 404))

    render(
      <MemoryRouter>
        <FlowEditor flowId={3} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText('Flow not found.')).toBeInTheDocument()
  })
})

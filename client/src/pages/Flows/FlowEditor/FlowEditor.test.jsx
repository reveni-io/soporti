import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import FlowEditor from './FlowEditor.jsx'

vi.mock('@xyflow/react', async importOriginal => {
  return {
    ...(await importOriginal()),
    ReactFlow: () => <div />,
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
      '/api/flows/3',
      '/api/flows',
      '/api/integrations',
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

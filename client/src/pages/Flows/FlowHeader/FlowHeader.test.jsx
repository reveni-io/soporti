import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import FlowHeader from './FlowHeader.jsx'

const EMPTY = { blocks: [], lines: [] }
const FLOWS = [
  { id: 3, name: 'Triage', enabled: true, graph: EMPTY },
  { id: 4, name: 'Release notes', enabled: false, graph: EMPTY },
]

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('FlowHeader', () => {
  it('links back to the flows and to the editor and the runs of this flow', () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ flows: [] }))

    render(
      <MemoryRouter>
        <FlowHeader flowId={3} current="runs" token="tok">
          <h1>Triage</h1>
        </FlowHeader>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Triage' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to flows' })).toHaveAttribute('href', '/flows')
    expect(screen.getByRole('link', { name: 'Editor' })).toHaveAttribute('href', '/flows/3')
    expect(screen.getByRole('link', { name: 'Editor' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Runs' })).toHaveAttribute('aria-current', 'page')
  })

  it('opens another flow in the same view, and closes the list with Escape', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ flows: FLOWS }))

    render(
      <MemoryRouter>
        <FlowHeader flowId={3} current="runs" token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Other flows' }))

    expect(screen.getByRole('link', { name: /Release notes/ })).toHaveAttribute('href', '/flows/4/runs')
    expect(screen.queryByRole('link', { name: /^Triage/ })).toBeNull()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('link', { name: /Release notes/ })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Other flows' }))
    await userEvent.click(screen.getByRole('link', { name: /Release notes/ }))
    expect(screen.queryByRole('link', { name: /Release notes/ })).toBeNull()
  })
})

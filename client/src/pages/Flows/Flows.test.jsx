import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FLOW_ASK_QUESTION, FLOW_RUN_DONE, FLOW_VIEW_ASK, FLOW_VIEW_RUNS } from '../../constants.js'
import Flows from './Flows.jsx'

vi.mock('../../hooks/useAuth/useAuth.js', () => ({
  useAuth: function useAuth() {
    return { token: 'tok', logout: vi.fn() }
  },
}))

const FLOW_PATH = '/api/flows/3'
const RUNS_PATH = `${FLOW_PATH}/runs`

function respond(body) {
  return { ok: true, status: 200, json: async () => body }
}

describe('Flows', () => {
  it('shows the list without a flow, and the editor of the flow it is given', async () => {
    global.fetch = vi.fn().mockImplementation(url => {
      if (url.endsWith(RUNS_PATH)) return Promise.resolve(respond({ runs: [] }))
      if (url.endsWith(FLOW_PATH))
        return Promise.resolve(respond({ flow: { id: 3, name: 'Triage', graph: { blocks: [], lines: [] } } }))
      return Promise.resolve(respond({ flows: [] }))
    })

    const { unmount } = render(
      <MemoryRouter>
        <Flows flowId={null} />
      </MemoryRouter>
    )

    expect(await screen.findByText('No flows yet. Start one with “New flow”.')).toBeInTheDocument()

    unmount()

    render(
      <MemoryRouter>
        <Flows flowId={3} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('textbox', { name: 'Flow name' })).toHaveValue('Triage')
  })

  it('shows the runs of the flow it is given', async () => {
    const run = {
      id: 8,
      status: FLOW_RUN_DONE,
      error: null,
      trigger: { subject: 'Charged twice' },
      steps: [],
      startedAt: '2026-12-18T12:20:00.000Z',
    }

    global.fetch = vi.fn().mockImplementation(url => {
      if (url.endsWith(RUNS_PATH)) return Promise.resolve(respond({ graph: { blocks: [], lines: [] }, runs: [run] }))
      return Promise.resolve(respond({ flow: { id: 3, name: 'Triage', graph: { blocks: [], lines: [] } } }))
    })

    render(
      <MemoryRouter>
        <Flows flowId={3} view={FLOW_VIEW_RUNS} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: 'Charged twice' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Triage' })).toBeInTheDocument()
  })

  it('shows the question of the link', async () => {
    const ask = {
      id: 5,
      kind: FLOW_ASK_QUESTION,
      text: 'Do we refund?',
      flowName: 'Refunds',
      createdAt: '2026-12-18',
      next: [],
    }

    global.fetch = vi.fn().mockResolvedValue(respond({ ask }))

    render(
      <MemoryRouter>
        <Flows askId={5} view={FLOW_VIEW_ASK} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('heading', { name: 'Do we refund?' })).toBeInTheDocument()
  })
})

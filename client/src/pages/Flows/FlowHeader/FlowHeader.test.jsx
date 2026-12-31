import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { FLOW_VIEW_RUNS } from '../../../constants.js'
import { ROUTES } from '../../../router/constants.js'
import FlowHeader from './FlowHeader.jsx'

const FLOW_ID_PARAM = ':flowId'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('FlowHeader', () => {
  it('links back to the flows and to the editor and the runs of this flow', () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ flows: [] }))

    render(
      <MemoryRouter>
        <FlowHeader flowId={3} current={FLOW_VIEW_RUNS} token="tok">
          <h1>Triage</h1>
        </FlowHeader>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Triage' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to flows' })).toHaveAttribute('href', ROUTES.FLOWS)
    expect(screen.getByRole('link', { name: 'Editor' })).toHaveAttribute('href', ROUTES.FLOW.replace(FLOW_ID_PARAM, 3))
    expect(screen.getByRole('link', { name: 'Editor' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Runs' })).toHaveAttribute('aria-current', 'page')
  })
})

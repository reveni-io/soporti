import { describe, it, expect, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { FLOW_VIEW_EDITOR, FLOW_VIEW_RUNS } from '../../../../constants.js'
import { flowRunsPath } from '../../block-catalog.js'
import FlowSwitcher from './FlowSwitcher.jsx'

const FLOWS_URL_RE = /\/api\/flows$/
const RELEASE_NOTES_RE = /Release notes/
const TRIAGE_RE = /^Triage/

const OTHER_FLOWS = 'Other flows'
const LIST_FAILED = 'Failed to list the flows.'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function settle() {
  return act(() => new Promise(resolve => setTimeout(resolve, 0)))
}

describe('FlowSwitcher', () => {
  it('opens another flow in the same view, and closes the list with Escape', async () => {
    const empty = { blocks: [], lines: [] }
    const flows = [
      { id: 3, name: 'Triage', enabled: true, graph: empty },
      { id: 4, name: 'Release notes', enabled: false, graph: empty },
    ]

    global.fetch = vi.fn().mockResolvedValue(respond({ flows }))

    render(
      <MemoryRouter>
        <FlowSwitcher flowId={3} current={FLOW_VIEW_RUNS} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: OTHER_FLOWS }))

    expect(screen.getByRole('link', { name: RELEASE_NOTES_RE })).toHaveAttribute('href', flowRunsPath(4))
    expect(screen.queryByRole('link', { name: TRIAGE_RE })).toBeNull()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('link', { name: RELEASE_NOTES_RE })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: OTHER_FLOWS }))
    await userEvent.click(screen.getByRole('link', { name: RELEASE_NOTES_RE }))

    expect(screen.queryByRole('link', { name: RELEASE_NOTES_RE })).toBeNull()
  })

  it('keeps its place in the header but offers nothing while loading or when there is no other flow', async () => {
    const empty = { blocks: [], lines: [] }
    const flows = [
      { id: 3, name: 'Triage', enabled: true, graph: empty },
      { id: 4, name: 'Release notes', enabled: false, graph: empty },
    ]

    global.fetch = vi.fn().mockResolvedValue(respond({ flows: [flows[0]] }))

    render(
      <MemoryRouter>
        <FlowSwitcher flowId={3} current={FLOW_VIEW_EDITOR} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('button', { name: OTHER_FLOWS, hidden: true })).toBeDisabled()

    await settle()

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(FLOWS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
    expect(screen.queryByRole('button', { name: OTHER_FLOWS })).toBeNull()
    expect(screen.getByRole('button', { name: OTHER_FLOWS, hidden: true })).toBeDisabled()
  })

  it('says why the other flows could not be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: LIST_FAILED }, 500))

    render(
      <MemoryRouter>
        <FlowSwitcher flowId={3} current={FLOW_VIEW_EDITOR} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByText(LIST_FAILED)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: OTHER_FLOWS })).toBeDisabled()
  })
})

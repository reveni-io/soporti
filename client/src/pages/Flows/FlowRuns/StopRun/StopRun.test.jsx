import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import StopRun from './StopRun.jsx'
import { FLOW_RUN_DONE, FLOW_RUN_STOPPED, FLOW_RUN_WAITING } from '../../../../constants.js'

const STOP_URL_RE = /\/api\/flows\/3\/runs\/9\/stop$/

const STOP_LABEL = 'Stop the run'
const TOKEN = 'tok'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('StopRun', () => {
  it('stops a waiting run and hands over to reload the runs', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ run: { id: 9, status: FLOW_RUN_STOPPED } }))

    const onStopped = vi.fn()

    render(
      <StopRun
        flowId={3}
        run={{ id: 9, status: FLOW_RUN_WAITING, isTest: false }}
        token={TOKEN}
        onLogout={vi.fn()}
        onStopped={onStopped}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: STOP_LABEL }))

    await waitFor(() => expect(screen.getByRole('button', { name: STOP_LABEL })).toBeEnabled())

    expect(onStopped).toHaveBeenCalledTimes(1)
    expect(onStopped).toHaveBeenCalledWith()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(STOP_URL_RE)
    expect(global.fetch.mock.calls[0][1]).toEqual({ method: 'POST', headers: { Authorization: `Bearer ${TOKEN}` } })
  })

  it('says why it could not stop the run', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Run not found.' }, 404))

    const onStopped = vi.fn()

    render(
      <StopRun
        flowId={3}
        run={{ id: 9, status: FLOW_RUN_WAITING, isTest: false }}
        token={TOKEN}
        onLogout={vi.fn()}
        onStopped={onStopped}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: STOP_LABEL }))

    expect(await screen.findByText('Run not found.')).toBeInTheDocument()
    expect(onStopped).not.toHaveBeenCalled()
  })

  it('shows nothing for a run that ended', () => {
    render(
      <StopRun
        flowId={3}
        run={{ id: 9, status: FLOW_RUN_DONE, isTest: false }}
        token={TOKEN}
        onLogout={vi.fn()}
        onStopped={vi.fn()}
      />
    )

    expect(screen.queryByRole('button', { name: STOP_LABEL })).toBeNull()
  })
})

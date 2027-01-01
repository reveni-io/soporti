import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import GoOn from './GoOn.jsx'
import { failedRunFixture, failedRunGraphFixture } from '../__fixtures__/failed-run.js'
import { CONFLICT_STATUS, FLOW_RUN_DONE, FLOW_RUN_RUNNING } from '../../../../constants.js'

const GO_ON_URL_RE = /\/api\/flows\/3\/runs\/9\/go-on$/
const NEXT_GO_ON_URL_RE = /\/api\/flows\/3\/runs\/10\/go-on$/

const GO_ON_LABEL = 'Go on from this block'
const NOT_FAILED_ERROR = 'Only a run that failed at a block can go on from it.'
const FAILED_GROUP_NAME = 'It failed here'

const TOKEN = 'tok'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('GoOn', () => {
  it('starts a run from the block that failed', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ run: { id: 10, status: FLOW_RUN_RUNNING } }, 202))

    const onStarted = vi.fn()

    render(
      <GoOn
        flowId={3}
        graph={failedRunGraphFixture}
        run={failedRunFixture}
        token={TOKEN}
        onLogout={vi.fn()}
        onStarted={onStarted}
      />
    )

    expect(screen.getByRole('group', { name: FAILED_GROUP_NAME })).toHaveTextContent(
      '“Slack message” failed. Fix it and go on from there: the blocks before it don’t run again.'
    )

    await userEvent.click(screen.getByRole('button', { name: GO_ON_LABEL }))

    expect(onStarted).toHaveBeenCalledTimes(1)
    expect(onStarted).toHaveBeenCalledWith({ id: 10, status: FLOW_RUN_RUNNING })
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch.mock.calls[0][0]).toMatch(GO_ON_URL_RE)
    expect(global.fetch.mock.calls[0][1].method).toBe('POST')
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${TOKEN}`)
  })

  it('says why it could not go on, and logs out on 401', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: NOT_FAILED_ERROR }, CONFLICT_STATUS))

    const onLogout = vi.fn()

    const { rerender } = render(
      <GoOn
        flowId={3}
        graph={failedRunGraphFixture}
        run={failedRunFixture}
        token={TOKEN}
        onLogout={onLogout}
        onStarted={vi.fn()}
        onStale={vi.fn()}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: GO_ON_LABEL }))

    expect(await screen.findByText(NOT_FAILED_ERROR)).toBeInTheDocument()

    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Expired.' }, 401))

    await userEvent.click(screen.getByRole('button', { name: GO_ON_LABEL }))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()

    rerender(
      <GoOn
        flowId={3}
        graph={failedRunGraphFixture}
        run={{ ...failedRunFixture, status: FLOW_RUN_DONE }}
        token={TOKEN}
        onLogout={onLogout}
        onStarted={vi.fn()}
      />
    )

    expect(screen.queryByRole('group', { name: FAILED_GROUP_NAME })).toBeNull()
  })

  it('lets you go on again when the run it started fails at the same block', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ run: { id: 10, status: FLOW_RUN_RUNNING } }, 202))

    const onStarted = vi.fn()

    const { rerender } = render(
      <GoOn
        flowId={3}
        graph={failedRunGraphFixture}
        run={failedRunFixture}
        token={TOKEN}
        onLogout={vi.fn()}
        onStarted={onStarted}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: GO_ON_LABEL }))

    rerender(
      <GoOn
        flowId={3}
        graph={failedRunGraphFixture}
        run={{ ...failedRunFixture, id: 10 }}
        token={TOKEN}
        onLogout={vi.fn()}
        onStarted={onStarted}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: GO_ON_LABEL }))

    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch.mock.calls[0][0]).toMatch(GO_ON_URL_RE)
    expect(global.fetch.mock.calls[0][1].method).toBe('POST')
    expect(global.fetch.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${TOKEN}`)
    expect(global.fetch.mock.calls[1][0]).toMatch(NEXT_GO_ON_URL_RE)
    expect(global.fetch.mock.calls[1][1].headers.Authorization).toBe(`Bearer ${TOKEN}`)
    expect(onStarted).toHaveBeenCalledTimes(2)
    expect(onStarted).toHaveBeenLastCalledWith({ id: 10, status: FLOW_RUN_RUNNING })
  })

  it('keeps saying why it could not go on once the reloaded run shows it already went on', async () => {
    const error = 'This run already went on from that block: open the newer run.'

    global.fetch = vi.fn().mockResolvedValue(respond({ error }, CONFLICT_STATUS))

    const onStale = vi.fn()

    const { rerender } = render(
      <GoOn
        flowId={3}
        graph={failedRunGraphFixture}
        run={failedRunFixture}
        token={TOKEN}
        onLogout={vi.fn()}
        onStarted={vi.fn()}
        onStale={onStale}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: GO_ON_LABEL }))

    rerender(
      <GoOn
        flowId={3}
        graph={failedRunGraphFixture}
        run={{ ...failedRunFixture, continuedAt: '2026-12-30T10:00:00.000Z' }}
        token={TOKEN}
        onLogout={vi.fn()}
        onStarted={vi.fn()}
        onStale={onStale}
      />
    )

    expect(onStale).toHaveBeenCalledTimes(1)
    expect(onStale).toHaveBeenCalledWith()
    expect(screen.getByText(error)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: GO_ON_LABEL })).toBeNull()
  })
})

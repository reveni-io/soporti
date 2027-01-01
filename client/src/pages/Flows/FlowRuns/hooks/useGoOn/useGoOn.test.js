import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useGoOn } from './useGoOn.js'
import { failedRunFixture, failedRunGraphFixture } from '../../__fixtures__/failed-run.js'
import {
  CONFLICT_STATUS,
  FLOW_OUT_PORT,
  FLOW_RUN_DONE,
  FLOW_RUN_FAILED,
  FLOW_RUN_RUNNING,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_ZENDESK_NOTE_BLOCK,
} from '../../../../../constants.js'

const GO_ON_URL_RE = /\/api\/flows\/3\/runs\/9\/go-on$/

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

describe('useGoOn', () => {
  it('finds the block a run failed at, and none for a run that did not fail there', () => {
    const { result, rerender } = renderHook(
      ({ run }) => useGoOn({ flowId: 3, run, graph: failedRunGraphFixture, token: 'tok' }),
      {
        initialProps: { run: failedRunFixture },
      }
    )

    expect(result.current.block).toEqual(failedRunGraphFixture.blocks[0])

    rerender({ run: { ...failedRunFixture, status: FLOW_RUN_DONE } })

    expect(result.current.block).toBeNull()

    rerender({ run: { ...failedRunFixture, steps: [{ blockId: 'gone', error: 'Failed.' }] } })

    expect(result.current.block).toBeNull()

    rerender({
      run: {
        ...failedRunFixture,
        steps: [...failedRunFixture.steps, { blockId: 'b', port: FLOW_OUT_PORT, values: {} }],
      },
    })

    expect(result.current.block).toEqual(failedRunGraphFixture.blocks[0])
  })

  it('offers no block when the one that failed was removed and a block of another kind took its id', () => {
    const failedBlock = failedRunGraphFixture.blocks[0]
    const replaced = {
      ...failedBlock,
      type: failedBlock.type === FLOW_ZENDESK_NOTE_BLOCK ? FLOW_SLACK_MESSAGE_BLOCK : FLOW_ZENDESK_NOTE_BLOCK,
    }
    const graph = { ...failedRunGraphFixture, blocks: [replaced, ...failedRunGraphFixture.blocks.slice(1)] }
    const run = { ...failedRunFixture, graph: failedRunGraphFixture }

    const { result, rerender } = renderHook(
      ({ current }) => useGoOn({ flowId: 3, run, graph: current, token: 'tok' }),
      {
        initialProps: { current: graph },
      }
    )

    expect(result.current.block).toBeNull()

    rerender({ current: failedRunGraphFixture })

    expect(result.current.block).toEqual(failedBlock)
  })

  it('names the block the run ended at when two blocks failed side by side', () => {
    const graph = {
      blocks: [
        { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, title: 'Zendesk note' },
        { id: 's', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Slack message' },
      ],
      lines: [],
    }
    const run = {
      id: 9,
      status: FLOW_RUN_FAILED,
      steps: [
        { blockId: 'n', error: 'Zendesk is down.' },
        { blockId: 's', error: 'Slack said not_in_channel.' },
      ],
    }

    const { result, rerender } = renderHook(({ blocks }) => useGoOn({ flowId: 3, run, graph: { ...graph, blocks } }), {
      initialProps: { blocks: graph.blocks },
    })

    expect(result.current.block).toEqual(graph.blocks[0])

    rerender({ blocks: [graph.blocks[1]] })

    expect(result.current.block).toEqual(graph.blocks[1])
  })

  it('reloads the runs when another tab already went on from that run', async () => {
    const error = 'This run already went on from that block: open the newer run.'
    const goOnRequest = { method: 'POST', headers: { Authorization: 'Bearer tok' } }

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(respond({ error }, CONFLICT_STATUS))
      .mockResolvedValueOnce(respond({ error: 'Down.' }, 500))

    const onStale = vi.fn()

    const { result } = renderHook(() => {
      return useGoOn({ flowId: 3, run: failedRunFixture, graph: failedRunGraphFixture, token: 'tok', onStale })
    })

    await act(() => result.current.handleGoOn())

    expect(result.current.error).toBe(error)
    expect(onStale).toHaveBeenCalledTimes(1)
    expect(onStale).toHaveBeenCalledWith()

    await act(() => result.current.handleGoOn())

    expect(result.current.error).toBe('Down.')
    expect(onStale).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledTimes(2)
    expect(global.fetch).toHaveBeenNthCalledWith(1, expect.stringMatching(GO_ON_URL_RE), goOnRequest)
    expect(global.fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(GO_ON_URL_RE), goOnRequest)
  })

  it('hands over the run it started and is ready to go on again', async () => {
    const goOnRequest = { method: 'POST', headers: { Authorization: 'Bearer tok' } }

    global.fetch = vi.fn().mockResolvedValue(respond({ run: { id: 10, status: FLOW_RUN_RUNNING } }, 202))

    const onStarted = vi.fn()

    const { result } = renderHook(() => {
      return useGoOn({ flowId: 3, run: failedRunFixture, graph: failedRunGraphFixture, token: 'tok', onStarted })
    })

    await act(() => result.current.handleGoOn())

    expect(onStarted).toHaveBeenCalledTimes(1)
    expect(onStarted).toHaveBeenCalledWith({ id: 10, status: FLOW_RUN_RUNNING })
    expect(result.current.isStarting).toBe(false)
    expect(result.current.error).toBeNull()
    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(GO_ON_URL_RE), goOnRequest)
  })
})

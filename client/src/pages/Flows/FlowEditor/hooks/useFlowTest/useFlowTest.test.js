import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import {
  FLOW_AGENT_BLOCK,
  FLOW_ASK_APPROVAL,
  FLOW_RUN_DONE,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_TEST_POLL_MS,
  FLOW_ZENDESK_NOTE_BLOCK,
} from '../../../../../constants.js'
import { useFlowTest } from './useFlowTest.js'

const TWO_POLLS_MS = 2 * FLOW_TEST_POLL_MS

const TESTS_PATH = '/api/flows/3/tests'
const TEST_RUN_PATH = `${TESTS_PATH}/11`
const START_TEST_ROUTE = `POST ${TESTS_PATH}`
const STOP_TEST_ROUTE = `DELETE ${TESTS_PATH}`
const CHECK_TEST_ROUTE = `GET ${TEST_RUN_PATH}`

const AUTH_HEADERS = { Authorization: 'Bearer tok' }

const SAVE_FAILED = 'Failed to save the flow.'
const STOPPED = 'You stopped the test.'

const onLogout = vi.fn()
const flush = vi.fn()

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const path = new URL(url, 'http://localhost').pathname
    const response = routes[`${options.method ?? 'GET'} ${path}`]

    return Promise.resolve(typeof response === 'function' ? response() : (response ?? respond({}, 404)))
  })
}

describe('useFlowTest', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts a test on the sample and follows it until it waits for an answer', async () => {
    const run = { id: 11, status: FLOW_RUN_RUNNING, steps: null, error: null }
    const ask = { id: 21, runId: 11, blockId: 'q', kind: FLOW_ASK_APPROVAL, title: 'You say yes', text: 'Send it?' }
    const sample = { subject: 'Damaged', customer: 'Alex', body: 'It broke.' }
    const polls = [respond({ run, ask: null }), respond({ run: { ...run, status: FLOW_RUN_WAITING }, ask })]

    mockApi({
      [START_TEST_ROUTE]: respond({ run }),
      [CHECK_TEST_ROUTE]: () => polls.shift() ?? respond({ run: { ...run, status: FLOW_RUN_WAITING }, ask }),
    })

    const { result } = renderHook(() => useFlowTest({ token: 'tok', flowId: 3, flush, onLogout }))

    await act(() => result.current.handleStart(sample))

    expect(result.current.test).toEqual({ run, ask: null })

    const starts = global.fetch.mock.calls.filter(([, options]) => options?.method === 'POST')

    expect(starts).toHaveLength(1)
    expect(starts[0][0]).toBe(TESTS_PATH)
    expect(starts[0][1]).toMatchObject({ method: 'POST', headers: AUTH_HEADERS })
    expect(JSON.parse(starts[0][1].body)).toEqual({ sample })

    await act(() => vi.advanceTimersByTimeAsync(TWO_POLLS_MS))

    await waitFor(() => expect(result.current.test.ask).toEqual(ask))

    await act(() => result.current.handleAnswered())

    expect(result.current.test).toEqual({ run: { ...run, status: FLOW_RUN_RUNNING }, ask: null })
  })

  it('keeps an answer given here when a check sent before it comes back still waiting', async () => {
    const run = { id: 11, status: FLOW_RUN_RUNNING, steps: null, error: null }
    const ask = { id: 21, runId: 11, blockId: 'q', kind: FLOW_ASK_APPROVAL, title: 'You say yes', text: 'Send it?' }
    const sample = { subject: 'Damaged', customer: 'Alex', body: 'It broke.' }
    const waiting = { run: { ...run, status: FLOW_RUN_WAITING }, ask }
    let answerCheck = null
    const polls = [() => respond(waiting), () => new Promise(resolve => (answerCheck = resolve))]

    mockApi({
      [START_TEST_ROUTE]: respond({ run: { ...run, status: FLOW_RUN_WAITING } }),
      [CHECK_TEST_ROUTE]: () => polls.shift()(),
    })

    const { result } = renderHook(() => useFlowTest({ token: 'tok', flowId: 3, flush, onLogout }))

    await act(() => result.current.handleStart(sample))

    await waitFor(() => expect(result.current.test.ask).toEqual(ask))

    await act(() => vi.advanceTimersByTimeAsync(TWO_POLLS_MS))

    await act(() => result.current.handleAnswered())

    await act(async () => {
      answerCheck(respond(waiting))
    })

    expect(result.current.test).toEqual({ run: { ...run, status: FLOW_RUN_RUNNING }, ask: null })

    const checks = global.fetch.mock.calls.filter(([url]) => url.endsWith(TEST_RUN_PATH))

    expect(checks).toHaveLength(2)
    expect(checks[1][1]).toMatchObject({ method: 'GET', headers: AUTH_HEADERS })
  })

  it('gives each block what the test asks and what it did there', async () => {
    const run = { id: 11, status: FLOW_RUN_RUNNING, steps: null, error: null }
    const sample = { subject: 'Damaged', customer: 'Alex', body: 'It broke.' }
    const steps = [{ blockId: 'n', values: { text: 'Thanks, Alex.' } }]

    mockApi({ [START_TEST_ROUTE]: respond({ run: { ...run, status: FLOW_RUN_WAITING, steps } }) })

    const { result } = renderHook(() => useFlowTest({ token: 'tok', flowId: 3, flush, onLogout }))

    const note = { id: 'n', type: FLOW_ZENDESK_NOTE_BLOCK, values: {} }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, values: {} }

    expect(result.current.forBlock(null)).toMatchObject({ ask: null, note: null })
    expect(result.current.marks).toBeNull()

    await act(() => result.current.handleStart(sample))

    expect(result.current.marks.blocks).toEqual({ n: FLOW_RUN_DONE })

    expect(result.current.forBlock(note)).toEqual({
      ask: null,
      note: 'Not sent, this is a test.\n\nThanks, Alex.',
      onAnswered: result.current.handleAnswered,
    })
    expect(result.current.forBlock(agent).note).toBeNull()
  })

  it('stops the test and shows how it ended', async () => {
    const run = { id: 11, status: FLOW_RUN_RUNNING, steps: null, error: null }
    const sample = { subject: 'Damaged', customer: 'Alex', body: 'It broke.' }

    mockApi({
      [START_TEST_ROUTE]: respond({ run: { ...run, status: FLOW_RUN_WAITING } }),
      [STOP_TEST_ROUTE]: respond({ ok: true }),
      [CHECK_TEST_ROUTE]: respond({
        run: { ...run, status: FLOW_RUN_STOPPED, error: STOPPED },
        ask: null,
      }),
    })

    const { result } = renderHook(() => useFlowTest({ token: 'tok', flowId: 3, flush, onLogout }))

    await act(() => result.current.handleStart(sample))
    await act(() => result.current.handleStop())

    const stops = global.fetch.mock.calls.filter(([, o]) => o?.method === 'DELETE')

    expect(stops).toHaveLength(1)
    expect(stops[0][0]).toBe(TESTS_PATH)
    expect(stops[0][1]).toMatchObject({ method: 'DELETE', headers: AUTH_HEADERS })
    expect(result.current.test.run.error).toBe(STOPPED)
    expect(result.current.isBusy).toBe(false)
  })

  it('saves what was drawn before it starts the test, and does not start it when the save fails', async () => {
    const run = { id: 11, status: FLOW_RUN_RUNNING, steps: null, error: null }
    const sample = { subject: 'Damaged', customer: 'Alex', body: 'It broke.' }
    const order = []
    const saving = vi.fn().mockImplementation(async () => order.push('save'))

    mockApi({
      [START_TEST_ROUTE]: () => {
        order.push('test')

        return respond({ run })
      },
    })

    const { result } = renderHook(() => useFlowTest({ token: 'tok', flowId: 3, flush: saving, onLogout }))

    await act(() => result.current.handleStart(sample))

    expect(saving).toHaveBeenCalledTimes(1)
    expect(saving).toHaveBeenCalledWith()
    expect(order).toEqual(['save', 'test'])

    saving.mockRejectedValueOnce(new Error(SAVE_FAILED))

    await act(() => result.current.handleStart(sample))

    expect(result.current.error).toBe(SAVE_FAILED)
    expect(order).toEqual(['save', 'test'])
  })

  it('says why the test could not start, and logs out when the session is gone', async () => {
    const sample = { subject: 'Damaged', customer: 'Alex', body: 'It broke.' }

    mockApi({ [START_TEST_ROUTE]: respond({ error: 'Add a block that starts the flow.' }, 422) })

    const { result } = renderHook(() => useFlowTest({ token: 'tok', flowId: 3, flush, onLogout }))

    await act(() => result.current.handleStart(sample))

    expect(result.current.error).toBe('Add a block that starts the flow.')

    mockApi({ [START_TEST_ROUTE]: respond({}, 401) })

    await act(() => result.current.handleStart(sample))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import {
  FLOW_AGENT_BLOCK,
  FLOW_ASK_QUESTION,
  FLOW_BOT_BLOCK,
  FLOW_CONDITION_BLOCK,
  FLOW_MAX_BLOCKS,
  FLOW_NAME_MAX_LENGTH,
  FLOW_NO_PORT,
  FLOW_OUT_PORT,
  FLOW_QUESTION_BLOCK,
  FLOW_RUN_DONE,
  FLOW_RUN_RUNNING,
  FLOW_RUN_STOPPED,
  FLOW_RUN_WAITING,
  FLOW_SCHEDULE_BLOCK,
  FLOW_SLACK_MESSAGE_BLOCK,
  FLOW_SPENT_PORT,
  FLOW_ZENDESK_NOTE_BLOCK,
  FLOW_ZENDESK_TICKETS_BLOCK,
  FLOW_ZENDESK_TICKETS_TITLE,
} from '../../../../constants.js'
import { FLOW_ID_PARAM, ROUTES } from '../../../../router/constants.js'
import { keepUnsavedDraft, restoreUnsavedDraft } from '../unsaved-drafts.js'
import FlowWorkbench from './FlowWorkbench.jsx'

vi.mock('@xyflow/react', async importOriginal => {
  return {
    ...(await importOriginal()),
    ReactFlow: function ReactFlow({ nodes, edges, onConnect, onConnectEnd, onNodesChange, onEdgesChange }) {
      return (
        <div>
          {nodes.map(node => (
            <button
              key={`move-${node.id}`}
              type="button"
              onClick={() => {
                onNodesChange([{ type: 'position', id: node.id, position: { x: 900, y: 40 }, dragging: true }])
              }}
            >
              Move {node.data.block.title}
            </button>
          ))}
          {edges.map(edge => (
            <button key={edge.id} type="button" onClick={() => onEdgesChange([{ type: 'remove', id: edge.id }])}>
              Delete line {edge.id}
            </button>
          ))}
          {nodes.map(node => (
            <button
              key={node.id}
              type="button"
              onClick={() => {
                onNodesChange(nodes.map(other => ({ type: 'select', id: other.id, selected: other === node })))
              }}
            >
              {node.data.block.title}
            </button>
          ))}
          <button type="button" onClick={() => onConnect({ source: 'a', sourceHandle: FLOW_OUT_PORT, target: 'b' })}>
            Draw a line
          </button>
          <button
            type="button"
            onClick={() => {
              onConnectEnd(null, {
                toNode: null,
                fromNode: { id: 'a' },
                fromHandle: { id: FLOW_OUT_PORT, type: 'source' },
              })
            }}
          >
            Drop a line
          </button>
        </div>
      )
    },
  }
})

const FLOW_PATH = '/api/flows/3'
const FLOW_TESTS_PATH = `${FLOW_PATH}/tests`
const FLOW_TEST_PATH = `${FLOW_TESTS_PATH}/11`

const INTEGRATIONS_PATH = '/api/integrations'
const BOTS_PATH = '/api/bots'

const FLOW_URL_RE = /\/api\/flows\/3$/
const FLOW_TESTS_URL_RE = /\/api\/flows\/3\/tests$/
const INTEGRATIONS_URL_RE = /\/api\/integrations$/
const BOTS_URL_RE = /\/api\/bots$/

const DELETE_LINE_RE = /^Delete line/
const FLOW_OFF_INCOMPLETE_RE = /The flow is off: this change left it incomplete/
const LEFT_INCOMPLETE_RE = /this change left it incomplete/
const FLOW_OFF_RE = /The flow is off/
const DROPPED_NOTICE_RE = /may not have been saved, and the flow was saved since/
const SLACK_MESSAGE_RE = /Slack message/
const ZENDESK_TICKETS_RE = new RegExp(FLOW_ZENDESK_TICKETS_TITLE)

const OPENED_AT = '2027-01-02T09:00:00.000Z'
const SAVED_AT = '2027-01-02T09:05:00.000Z'

const AFTER_SAVE_DELAY_MS = 800
const TEST_END_TIMEOUT_MS = 4000

const AUTHORIZATION = 'Bearer tok'
const AUTH_HEADERS = { Authorization: AUTHORIZATION }
const GET_OPTIONS = { method: 'GET', headers: AUTH_HEADERS }

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const path = new URL(url, 'http://localhost').pathname
    const response = routes[`${options.method ?? 'GET'} ${path}`]

    return Promise.resolve(typeof response === 'function' ? response(options) : (response ?? respond({}, 404)))
  })
}

function callsTo(method) {
  return global.fetch.mock.calls.filter(([, options]) => options?.method === method)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('FlowWorkbench', () => {
  it('shows the flow and saves a new name on its own', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

    mockApi({
      [`PUT ${FLOW_PATH}`]: options => respond({ flow: { ...flow, ...JSON.parse(options.body) } }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const name = await screen.findByRole('textbox', { name: 'Flow name' })

    expect(name).toHaveAttribute('maxLength', String(FLOW_NAME_MAX_LENGTH))

    await userEvent.type(name, ' to Slack')

    expect(screen.getByRole('link', { name: 'Back to flows' })).toHaveAttribute('href', ROUTES.FLOWS)
    expect(screen.getByRole('status')).toHaveTextContent('Saving…')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))
    expect(callsTo('PUT')).toHaveLength(1)
    expect(JSON.parse(callsTo('PUT')[0][1].body)).toEqual({ name: 'Urgent tickets to Slack', graph: flow.graph })
  })

  it('saves nothing when a flow opens unchanged, whatever order its stored graph keeps its keys in', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: true, graph: { lines: [], blocks: [] } }

    mockApi({})

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await screen.findByRole('textbox', { name: 'Flow name' })
    await act(() => new Promise(resolve => setTimeout(resolve, AFTER_SAVE_DELAY_MS)))

    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    expect(callsTo('PUT')).toEqual([])
  })

  it('opens with the change that failed to save when the editor last closed, and saves it', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const unsaved = { name: 'Urgent tickets to Slack', graph: flow.graph }

    keepUnsavedDraft(3, unsaved)
    mockApi({
      [`PUT ${FLOW_PATH}`]: options => respond({ flow: { ...flow, ...JSON.parse(options.body) } }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(await screen.findByRole('textbox', { name: 'Flow name' })).toHaveValue('Urgent tickets to Slack')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))
    expect(callsTo('PUT')).toHaveLength(1)
    expect(JSON.parse(callsTo('PUT')[0][1].body)).toEqual(unsaved)
    expect(restoreUnsavedDraft({ id: 3 })).toBeNull()
  })

  it('says so when the change that failed to save was dropped because the flow was saved elsewhere since', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] }, savedAt: SAVED_AT }

    keepUnsavedDraft(3, { name: 'Urgent tickets to Slack', graph: flow.graph }, OPENED_AT)
    mockApi({})

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('textbox', { name: 'Flow name' })).toHaveValue('Urgent tickets')
    expect(screen.getByText(DROPPED_NOTICE_RE)).toBeInTheDocument()

    await act(() => new Promise(resolve => setTimeout(resolve, AFTER_SAVE_DELAY_MS)))

    expect(callsTo('PUT')).toEqual([])
  })

  it('turns the flow on, and says why it cannot be turned on', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

    mockApi({
      [`PATCH ${FLOW_PATH}`]: respond({ flow: { ...flow, enabled: true } }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('switch', { name: 'Off' }))

    expect(await screen.findByRole('switch', { name: 'On' })).toHaveAttribute('aria-checked', 'true')
    expect(callsTo('PATCH')).toHaveLength(1)
    expect(JSON.parse(callsTo('PATCH')[0][1].body)).toEqual({ enabled: true })

    mockApi({ [`PATCH ${FLOW_PATH}`]: respond({ error: 'Add a block that starts the flow.' }, 422) })

    await userEvent.click(screen.getByRole('switch', { name: 'On' }))

    expect(await screen.findByText('Add a block that starts the flow.')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'On' })).toBeEnabled()
  })

  it('shows each block its own field names when you pick another block', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const blocks = [
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Write the reply',
        ref: 'draft',
        x: 0,
        y: 0,
        values: { outputs: ['answer'] },
      },
      {
        id: 'c',
        type: FLOW_AGENT_BLOCK,
        title: 'Try to break it',
        ref: 'review',
        x: 0,
        y: 0,
        values: { outputs: ['answer'] },
      },
    ]

    mockApi({ [`GET ${INTEGRATIONS_PATH}`]: respond({ integrations: [] }) })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph: { blocks, lines: [] } }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Write the reply' }))
    await userEvent.clear(screen.getByRole('textbox', { name: 'Field name' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'Field name' }), '2')

    expect(screen.getByRole('textbox', { name: 'Field name' })).toHaveValue('2')

    await userEvent.click(screen.getByRole('button', { name: 'Try to break it' }))

    expect(screen.getByRole('textbox', { name: 'Field name' })).toHaveValue('answer')
    expect(screen.getByRole('textbox', { name: 'Field name' })).toHaveAttribute('aria-invalid', 'false')
  })

  it('loads the sources once for the whole editor, whichever agent is picked', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const blocks = [
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Write the reply',
        ref: 'draft',
        x: 0,
        y: 0,
        values: { outputs: ['answer'] },
      },
      {
        id: 'c',
        type: FLOW_AGENT_BLOCK,
        title: 'Try to break it',
        ref: 'review',
        x: 0,
        y: 0,
        values: { outputs: ['answer'] },
      },
    ]

    mockApi({
      [`GET ${INTEGRATIONS_PATH}`]: respond({ integrations: [{ id: 'notion', name: 'Notion', selectable: true }] }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph: { blocks, lines: [] } }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Write the reply' }))
    await userEvent.click(screen.getByText('Advanced options'))

    expect(await screen.findByRole('button', { name: 'Notion' })).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(screen.getByRole('button', { name: 'Try to break it' }))
    await userEvent.click(screen.getByText('Advanced options'))

    expect(screen.getByRole('button', { name: 'Notion' })).toHaveAttribute('aria-pressed', 'true')

    const sourceLoads = global.fetch.mock.calls.filter(([url]) => INTEGRATIONS_URL_RE.test(url))

    expect(sourceLoads).toHaveLength(1)
    expect(sourceLoads[0][1]).toEqual(GET_OPTIONS)
  })

  it('loads a list to pick from once while the editor is open, and again the next time it opens', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const blocks = [
      { id: 'b', type: FLOW_BOT_BLOCK, title: 'Ask Ops', ref: 'ops', x: 0, y: 0, values: {} },
      { id: 'c', type: FLOW_BOT_BLOCK, title: 'Ask Billing', ref: 'billing', x: 0, y: 0, values: {} },
    ]

    const botAnswers = [respond({ bots: [{ id: 4, name: 'Ops' }] })]

    mockApi({ [`GET ${BOTS_PATH}`]: () => botAnswers.shift() ?? new Promise(() => {}) })

    const { unmount } = render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph: { blocks, lines: [] } }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Ask Ops' }))

    expect(await screen.findByRole('option', { name: 'Ops' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Ask Billing' }))

    expect(screen.queryByText('Loading your bots…')).toBeNull()
    expect(screen.getByRole('option', { name: 'Ops' })).toBeInTheDocument()

    const firstBotLoads = global.fetch.mock.calls.filter(([url]) => BOTS_URL_RE.test(url))

    expect(firstBotLoads).toHaveLength(1)
    expect(firstBotLoads[0][1]).toEqual(GET_OPTIONS)

    unmount()
    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph: { blocks, lines: [] } }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('button', { name: 'Ask Billing' }))

    expect(screen.getByText('Loading your bots…')).toBeInTheDocument()

    const botLoads = global.fetch.mock.calls.filter(([url]) => BOTS_URL_RE.test(url))

    expect(botLoads).toHaveLength(2)
    expect(botLoads[1][1]).toEqual(GET_OPTIONS)
  })

  it('says when an edit left a running flow incomplete and turned it off', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

    mockApi({
      [`PUT ${FLOW_PATH}`]: options => {
        return respond({ flow: { ...flow, ...JSON.parse(options.body), enabled: false }, turnedOff: true })
      },
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, enabled: true }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.type(screen.getByRole('textbox', { name: 'Flow name' }), '!')

    expect(await screen.findByText(FLOW_OFF_INCOMPLETE_RE)).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Off' })).toHaveAttribute('aria-checked', 'false')
    expect(callsTo('PUT')).toHaveLength(1)
    expect(callsTo('PUT')[0][0]).toMatch(FLOW_URL_RE)
    expect(JSON.parse(callsTo('PUT')[0][1].body)).toEqual({ name: 'Urgent tickets!', graph: flow.graph })
  })

  it('shows a flow turned off while it was open as off, without blaming the next change', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

    mockApi({
      [`PUT ${FLOW_PATH}`]: options => {
        return respond({ flow: { ...flow, ...JSON.parse(options.body), enabled: false }, turnedOff: false })
      },
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, enabled: true }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.type(screen.getByRole('textbox', { name: 'Flow name' }), '!')

    expect(await screen.findByRole('switch', { name: 'Off' })).toHaveAttribute('aria-checked', 'false')
    expect(screen.queryByText(LEFT_INCOMPLETE_RE)).not.toBeInTheDocument()
    expect(callsTo('PUT')).toHaveLength(1)
    expect(JSON.parse(callsTo('PUT')[0][1].body)).toEqual({ name: 'Urgent tickets!', graph: flow.graph })
  })

  it('saves the last change before turning the flow on', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

    mockApi({
      [`PUT ${FLOW_PATH}`]: options => respond({ flow: { ...flow, ...JSON.parse(options.body) } }),
      [`PATCH ${FLOW_PATH}`]: respond({ flow: { ...flow, enabled: true } }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.type(screen.getByRole('textbox', { name: 'Flow name' }), '!')
    await userEvent.click(screen.getByRole('switch', { name: 'Off' }))

    expect(await screen.findByRole('switch', { name: 'On' })).toHaveAttribute('aria-checked', 'true')

    const writes = global.fetch.mock.calls.map(([, options]) => options?.method).filter(method => method !== 'GET')

    expect(writes).toEqual(['PUT', 'PATCH'])
    expect(callsTo('PUT')[0][0]).toMatch(FLOW_URL_RE)
    expect(JSON.parse(callsTo('PUT')[0][1].body)).toEqual({ name: 'Urgent tickets!', graph: flow.graph })
    expect(callsTo('PATCH')[0][0]).toMatch(FLOW_URL_RE)
    expect(callsTo('PATCH')[0][1]).toMatchObject({ headers: AUTH_HEADERS })
    expect(JSON.parse(callsTo('PATCH')[0][1].body)).toEqual({ enabled: true })
  })

  it('keeps the flow on when the save waiting for its turn finds nothing left to write', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

    mockApi({
      [`PUT ${FLOW_PATH}`]: options => respond({ flow: { ...flow, ...JSON.parse(options.body) } }),
      [`PATCH ${FLOW_PATH}`]: respond({ flow: { ...flow, enabled: true } }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.type(screen.getByRole('textbox', { name: 'Flow name' }), '!')
    await userEvent.click(screen.getByRole('switch', { name: 'Off' }))

    await screen.findByRole('switch', { name: 'On' })

    await act(() => new Promise(resolve => setTimeout(resolve, AFTER_SAVE_DELAY_MS)))

    expect(screen.getByRole('switch', { name: 'On' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText(FLOW_OFF_RE)).not.toBeInTheDocument()
    expect(callsTo('PUT')).toHaveLength(1)
    expect(callsTo('PUT')[0][0]).toMatch(FLOW_URL_RE)
    expect(JSON.parse(callsTo('PUT')[0][1].body)).toEqual({ name: 'Urgent tickets!', graph: flow.graph })
  })

  it('ignores a second click on the switch until the first one is answered', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    let answerPatch

    mockApi({
      [`PATCH ${FLOW_PATH}`]: () => {
        return new Promise(resolve => {
          answerPatch = () => resolve(respond({ flow: { ...flow, enabled: true } }))
        })
      },
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(screen.getByRole('switch', { name: 'Off' }))

    expect(screen.getByRole('switch', { name: 'Off' })).toBeDisabled()

    await userEvent.click(screen.getByRole('switch', { name: 'Off' }))
    await act(async () => answerPatch())

    expect(await screen.findByRole('switch', { name: 'On' })).toBeEnabled()
    expect(callsTo('PATCH')).toHaveLength(1)
    expect(callsTo('PATCH')[0][0]).toMatch(FLOW_URL_RE)
    expect(JSON.parse(callsTo('PATCH')[0][1].body)).toEqual({ enabled: true })
  })

  it('logs out when the session is gone while turning it on', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const onLogout = vi.fn()

    mockApi({ [`PATCH ${FLOW_PATH}`]: respond({}, 401) })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={onLogout} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('switch', { name: 'Off' }))

    expect(onLogout).toHaveBeenCalledTimes(1)
    expect(onLogout).toHaveBeenCalledWith()
  })

  it('saves the blocks added and the lines drawn', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const blocks = [
      { id: 'a', type: FLOW_SCHEDULE_BLOCK, title: 'Every Friday', ref: 'run', x: 48, y: 200, values: {} },
      { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Sum it up', ref: 'agent', x: 328, y: 200, values: {} },
    ]

    mockApi({
      [`PUT ${FLOW_PATH}`]: options => respond({ flow: { ...flow, ...JSON.parse(options.body) } }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph: { blocks, lines: [] } }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Draw a line' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add block' }))
    await userEvent.click(screen.getByRole('button', { name: SLACK_MESSAGE_RE }))

    expect(screen.getByRole('textbox', { name: 'Block name' })).toHaveValue('Slack message')
    await waitFor(() => expect(callsTo('PUT')).toHaveLength(1))
    expect(JSON.parse(callsTo('PUT')[0][1].body).graph).toEqual({
      blocks: [
        ...blocks,
        { id: 'b2', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Slack message', ref: 'slack', x: 608, y: 200, values: {} },
      ],
      lines: [{ from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }],
    })
  })

  it('saves what the inspector changes in the picked block and its lines', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const blocks = [
      {
        id: 'b',
        type: FLOW_AGENT_BLOCK,
        title: 'Write the reply',
        ref: 'draft',
        x: 0,
        y: 0,
        values: { outputs: ['reply'] },
      },
      { id: 'd', type: FLOW_CONDITION_BLOCK, title: 'Does it hold?', ref: 'holds', x: 0, y: 0, values: {} },
      { id: 'e', type: FLOW_SLACK_MESSAGE_BLOCK, title: 'Tell the team', ref: 'slack', x: 0, y: 0, values: {} },
    ]
    const lines = [
      { from: 'b', port: FLOW_OUT_PORT, to: 'd', max: null },
      { from: 'd', port: FLOW_NO_PORT, to: 'b', max: 2 },
      { from: 'd', port: FLOW_SPENT_PORT, to: 'e', max: null },
    ]

    mockApi({
      [`PUT ${FLOW_PATH}`]: options => respond({ flow: { ...flow, ...JSON.parse(options.body) } }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph: { blocks, lines } }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Does it hold?' }))
    await userEvent.click(screen.getByRole('button', { name: '@draft.reply' }))
    await userEvent.click(screen.getByRole('button', { name: '5 times' }))
    await userEvent.click(screen.getByRole('button', { name: 'Remove the line to Write the reply' }))
    await userEvent.click(screen.getByRole('button', { name: 'Tell the team' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete block' }))

    expect(screen.getByRole('status')).toHaveTextContent('Saving…')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Saved'))
    expect(callsTo('PUT')).toHaveLength(1)
    expect(JSON.parse(callsTo('PUT')[0][1].body).graph).toEqual({
      blocks: [blocks[0], { ...blocks[1], values: { field: '@draft.reply' } }],
      lines: [lines[0]],
    })
  })

  it('deletes the flow once confirmed and goes back to the list', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

    mockApi({ [`DELETE ${FLOW_PATH}`]: respond({ ok: true }) })

    render(
      <MemoryRouter initialEntries={[ROUTES.FLOW.replace(FLOW_ID_PARAM, flow.id)]}>
        <Routes>
          <Route path={ROUTES.FLOW} element={<FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />} />
          <Route path={ROUTES.FLOWS} element={<p>The list</p>} />
        </Routes>
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Delete flow' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByText('The list')).toBeInTheDocument()
    expect(callsTo('DELETE')).toHaveLength(1)
    expect(callsTo('DELETE')[0][0]).toMatch(FLOW_URL_RE)
    expect(callsTo('DELETE')[0][1].headers.Authorization).toBe(AUTHORIZATION)
  })

  it('says why the flow could not be deleted', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

    mockApi({ [`DELETE ${FLOW_PATH}`]: respond({ error: 'Failed.' }, 500) })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Delete flow' }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByText('Failed.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Yes, delete' })).toBeEnabled()
  })

  it('tests the flow on a sample ticket and shows what each block gave', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 0,
      y: 0,
      values: {},
    }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft', x: 0, y: 0, values: {} }
    const graph = { blocks: [start, agent], lines: [{ from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }] }
    const steps = [
      { blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'My order arrived damaged' } },
      { blockId: 'b', port: FLOW_OUT_PORT, values: { reply: 'Sorry about the mug.' } },
    ]

    mockApi({
      [`POST ${FLOW_TESTS_PATH}`]: respond({ run: { id: 11, status: FLOW_RUN_RUNNING, steps: null } }),
      [`GET ${FLOW_TEST_PATH}`]: respond({ run: { id: 11, status: FLOW_RUN_DONE, steps }, ask: null }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Test flow' }))

    await screen.findByText(
      'The test reached the end. Pick a block to see what it gave.',
      {},
      { timeout: TEST_END_TIMEOUT_MS }
    )

    await userEvent.click(screen.getByRole('button', { name: 'Write the reply' }))

    expect(screen.getByRole('region', { name: 'Last test' })).toHaveTextContent('reply: Sorry about the mug.')
    expect(callsTo('POST')).toHaveLength(1)
    expect(JSON.parse(callsTo('POST')[0][1].body).sample.subject).toBe('My order arrived damaged')
  })

  it('stops a running test from the bar and shows that it stopped', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 0,
      y: 0,
      values: {},
    }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Write the reply', ref: 'draft', x: 0, y: 0, values: {} }
    const graph = { blocks: [start, agent], lines: [{ from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }] }
    let run = { id: 11, status: FLOW_RUN_RUNNING, steps: null, error: null }

    mockApi({
      [`POST ${FLOW_TESTS_PATH}`]: respond({ run }),
      [`GET ${FLOW_TEST_PATH}`]: () => respond({ run, ask: null }),
      [`DELETE ${FLOW_TESTS_PATH}`]: () => {
        run = { ...run, status: FLOW_RUN_STOPPED, error: 'You stopped the test.' }
        return respond({ ok: true })
      },
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Test flow' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Stop the test' }))

    expect(await screen.findByText('Stopped: You stopped the test.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Test flow' })).toBeEnabled()
    expect(callsTo('DELETE')).toHaveLength(1)
    expect(callsTo('DELETE')[0][0]).toMatch(FLOW_TESTS_URL_RE)
  })

  it('undoes the last change to the drawing', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }

    mockApi({
      [`PUT ${FLOW_PATH}`]: options => respond({ flow: { ...flow, ...JSON.parse(options.body) } }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={flow} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    const undo = await screen.findByRole('button', { name: 'Undo' })

    expect(undo).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Add block' }))
    await userEvent.click(screen.getByRole('button', { name: ZENDESK_TICKETS_RE }))

    expect(screen.getByRole('button', { name: FLOW_ZENDESK_TICKETS_TITLE })).toBeInTheDocument()

    await userEvent.click(undo)

    expect(screen.queryByRole('button', { name: FLOW_ZENDESK_TICKETS_TITLE })).toBeNull()
    expect(undo).toBeDisabled()
  })

  it('undoes moving a block and deleting a line', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 0,
      y: 0,
      values: {},
    }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', x: 280, y: 0, values: {} }
    const graph = { blocks: [start, agent], lines: [{ from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }] }

    mockApi({
      [`PUT ${FLOW_PATH}`]: options => respond({ flow: { ...flow, ...JSON.parse(options.body) } }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Move Triage' }))
    await userEvent.click(screen.getByRole('button', { name: DELETE_LINE_RE }))

    expect(screen.queryByRole('button', { name: DELETE_LINE_RE })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(screen.getByRole('button', { name: DELETE_LINE_RE })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
  })

  it('keeps the answer typed for a test when another block is picked', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 0,
      y: 0,
      values: {},
    }
    const question = { id: 'b', type: FLOW_QUESTION_BLOCK, title: 'Ask the plan', ref: 'plan', x: 0, y: 0, values: {} }
    const graph = { blocks: [start, question], lines: [{ from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null }] }
    const steps = [{ blockId: 'a', port: FLOW_OUT_PORT, values: { subject: 'Which plan fits me?' } }]

    mockApi({
      [`POST ${FLOW_TESTS_PATH}`]: respond({ run: { id: 11, status: FLOW_RUN_RUNNING, steps: null } }),
      [`GET ${FLOW_TEST_PATH}`]: respond({
        run: { id: 11, status: FLOW_RUN_WAITING, steps },
        ask: { id: 7, kind: FLOW_ASK_QUESTION, text: 'Which plan?', blockId: 'b' },
      }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Test flow' }))
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Your answer' }, { timeout: TEST_END_TIMEOUT_MS }),
      'Pro'
    )
    await userEvent.click(screen.getByRole('button', { name: 'New tickets' }))

    expect(screen.getByRole('textbox', { name: 'Your answer' })).toHaveValue('Pro')
  })

  it('offers no block to add once the flow has as many as the server takes, and says why', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const blocks = Array.from({ length: FLOW_MAX_BLOCKS }, (_, at) => {
      return {
        id: `n${at}`,
        type: FLOW_ZENDESK_NOTE_BLOCK,
        title: `Note ${at}`,
        ref: `note${at}`,
        x: 0,
        y: 0,
        values: {},
      }
    })

    mockApi({})

    render(
      <MemoryRouter>
        <FlowWorkbench flow={{ ...flow, graph: { blocks, lines: [] } }} token="tok" onLogout={vi.fn()} />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Add block' }))

    expect(screen.getByText('A flow can have up to 30 blocks. Delete one to add another.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: SLACK_MESSAGE_RE })).not.toBeInTheDocument()
  })

  it('adds what comes next from a dropped line, or links a block already there', async () => {
    const flow = { id: 3, name: 'Urgent tickets', enabled: false, graph: { blocks: [], lines: [] } }
    const start = {
      id: 'a',
      type: FLOW_ZENDESK_TICKETS_BLOCK,
      title: 'New tickets',
      ref: 'ticket',
      x: 48,
      y: 200,
      values: {},
    }
    const agent = { id: 'b', type: FLOW_AGENT_BLOCK, title: 'Triage', ref: 'triage', x: 328, y: 200, values: {} }

    mockApi({
      [`PUT ${FLOW_PATH}`]: options => respond({ flow: { ...flow, ...JSON.parse(options.body) } }),
    })

    render(
      <MemoryRouter>
        <FlowWorkbench
          flow={{ ...flow, graph: { blocks: [start, agent], lines: [] } }}
          token="tok"
          onLogout={vi.fn()}
        />
      </MemoryRouter>
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Drop a line' }))

    expect(screen.queryByRole('region', { name: 'Starts' })).toBeNull()

    await userEvent.click(within(screen.getByRole('region', { name: 'Already in this flow' })).getByRole('button'))

    await waitFor(() => expect(callsTo('PUT')).toHaveLength(1))
    expect(JSON.parse(callsTo('PUT')[0][1].body).graph.lines).toEqual([
      { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
    ])

    await userEvent.click(screen.getByRole('button', { name: 'New tickets' }))
    await userEvent.click(screen.getByRole('button', { name: 'Connect to another block' }))

    expect(screen.queryByRole('region', { name: 'Already in this flow' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: SLACK_MESSAGE_RE }))

    expect(screen.queryByRole('dialog', { name: 'What comes next?' })).toBeNull()
    await waitFor(() => expect(callsTo('PUT')).toHaveLength(2))
    expect(JSON.parse(callsTo('PUT')[1][1].body).graph).toMatchObject({
      blocks: [start, agent, { id: 'b2', type: FLOW_SLACK_MESSAGE_BLOCK, x: 328, y: 200 }],
      lines: [
        { from: 'a', port: FLOW_OUT_PORT, to: 'b', max: null },
        { from: 'a', port: FLOW_OUT_PORT, to: 'b2', max: null },
      ],
    })
  })
})

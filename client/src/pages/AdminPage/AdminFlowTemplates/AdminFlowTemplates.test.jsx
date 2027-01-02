import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminFlowTemplates from './AdminFlowTemplates.jsx'
import { FLOW_AGENT_BLOCK, FLOW_GMAIL_EMAILS_BLOCK } from '../../../constants.js'

const TEST_ORIGIN = 'http://localhost'
const FLOWS_PATH = '/api/flows'
const FLOW_TEMPLATES_PATH = '/api/flows/templates'
const ADMIN_FLOW_TEMPLATES_PATH = '/api/admin/flow-templates'

const TOKEN = 'tok'
const AUTH_HEADERS = { Authorization: `Bearer ${TOKEN}` }

const TEMPLATE_NAME = 'Legal replies'
const TEMPLATE_USE = 'Answers legal emails.'
const OTHER_FLOW = 'Ops digest'
const OTHER_USE = 'Sums up the day.'

const FLOWS_FAILED = 'Failed to list your flows.'
const TEMPLATES_FAILED = 'Failed to list the templates.'

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

function mockApi(routes) {
  global.fetch = vi.fn().mockImplementation((url, options = {}) => {
    const path = new URL(url, TEST_ORIGIN).pathname
    const response = routes[`${options.method ?? 'GET'} ${path}`]

    return Promise.resolve(typeof response === 'function' ? response() : (response ?? respond({}, 404)))
  })
}

function callsTo(method, path) {
  return global.fetch.mock.calls.filter(
    ([url, options = {}]) => (options.method ?? 'GET') === method && new URL(url, TEST_ORIGIN).pathname === path
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AdminFlowTemplates', () => {
  it('lists the flows shared with everyone and shares another one of yours', async () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_GMAIL_EMAILS_BLOCK },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }
    const template = { id: 'a1b2c3d4', name: TEMPLATE_NAME, about: TEMPLATE_USE, graph }
    const flow = { id: 3, name: OTHER_FLOW, graph }
    let templates = [template]
    let finishSharing

    mockApi({
      [`GET ${FLOW_TEMPLATES_PATH}`]: () => respond({ templates }),
      [`GET ${FLOWS_PATH}`]: respond({ flows: [flow] }),
      [`POST ${ADMIN_FLOW_TEMPLATES_PATH}`]: () => {
        templates = [template, { ...template, id: 'ffffffff', name: OTHER_FLOW, about: OTHER_USE }]

        return new Promise(resolve => (finishSharing = () => resolve(respond({ template: templates[1] }, 201))))
      },
    })

    render(<AdminFlowTemplates token={TOKEN} onLogout={vi.fn()} />)

    expect(await screen.findByRole('cell', { name: TEMPLATE_USE })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: '2' })).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Flow to share' }), OTHER_FLOW)
    await userEvent.type(screen.getByRole('textbox', { name: 'What it does' }), OTHER_USE)
    await userEvent.click(screen.getByRole('button', { name: 'Share with everyone' }))

    expect(await screen.findByRole('button', { name: 'Sharing...' })).toBeDisabled()

    finishSharing()

    expect(await screen.findByRole('cell', { name: OTHER_USE })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'What it does' })).toHaveValue('')

    const posts = callsTo('POST', ADMIN_FLOW_TEMPLATES_PATH)

    expect(posts).toHaveLength(1)
    expect(JSON.parse(posts[0][1].body)).toEqual({ flowId: 3, about: OTHER_USE })
  })

  it('stops sharing a flow once you confirm, and says why sharing failed', async () => {
    const graph = {
      blocks: [
        { id: 'a', type: FLOW_GMAIL_EMAILS_BLOCK },
        { id: 'b', type: FLOW_AGENT_BLOCK },
      ],
      lines: [],
    }
    const template = { id: 'a1b2c3d4', name: TEMPLATE_NAME, about: TEMPLATE_USE, graph }
    const flow = { id: 3, name: OTHER_FLOW, graph }
    const templatePath = `${ADMIN_FLOW_TEMPLATES_PATH}/${template.id}`
    let templates = [template]

    mockApi({
      [`GET ${FLOW_TEMPLATES_PATH}`]: () => respond({ templates }),
      [`GET ${FLOWS_PATH}`]: respond({ flows: [flow] }),
      [`DELETE ${templatePath}`]: () => {
        templates = []

        return respond({})
      },
      [`POST ${ADMIN_FLOW_TEMPLATES_PATH}`]: respond({ error: 'Flow not found.' }, 404),
    })

    render(<AdminFlowTemplates token={TOKEN} onLogout={vi.fn()} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))

    expect(screen.getByText(`Stop sharing “${TEMPLATE_NAME}”?`)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByText('Nothing shared yet.')).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: TEMPLATE_USE })).not.toBeInTheDocument()
    expect(callsTo('GET', FLOW_TEMPLATES_PATH)).toHaveLength(2)
    expect(callsTo('GET', FLOW_TEMPLATES_PATH)[1][1]).toEqual({ method: 'GET', headers: AUTH_HEADERS })

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Flow to share' }), OTHER_FLOW)
    await userEvent.type(screen.getByRole('textbox', { name: 'What it does' }), OTHER_USE)
    await userEvent.click(screen.getByRole('button', { name: 'Share with everyone' }))

    expect(await screen.findByText('Flow not found.')).toBeInTheDocument()
    expect(callsTo('DELETE', templatePath)).toHaveLength(1)
    expect(callsTo('DELETE', templatePath)[0][1]).toEqual({ method: 'DELETE', headers: AUTH_HEADERS })
  })

  it('keeps the list and the share form when the list fails to load again after sharing', async () => {
    const graph = { blocks: [{ id: 'a', type: FLOW_GMAIL_EMAILS_BLOCK }], lines: [] }
    const template = { id: 'a1b2c3d4', name: TEMPLATE_NAME, about: TEMPLATE_USE, graph }
    const flow = { id: 3, name: OTHER_FLOW, graph }
    let templatesResponse = respond({ templates: [template] })

    mockApi({
      [`GET ${FLOW_TEMPLATES_PATH}`]: () => templatesResponse,
      [`GET ${FLOWS_PATH}`]: respond({ flows: [flow] }),
      [`POST ${ADMIN_FLOW_TEMPLATES_PATH}`]: () => {
        templatesResponse = respond({ error: TEMPLATES_FAILED }, 500)

        return respond({ template: { ...template, id: 'ffffffff', name: OTHER_FLOW, about: OTHER_USE } }, 201)
      },
    })

    render(<AdminFlowTemplates token={TOKEN} onLogout={vi.fn()} />)

    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Flow to share' }), OTHER_FLOW)
    await userEvent.type(screen.getByRole('textbox', { name: 'What it does' }), OTHER_USE)
    await userEvent.click(screen.getByRole('button', { name: 'Share with everyone' }))

    expect(await screen.findByText(TEMPLATES_FAILED)).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: TEMPLATE_USE })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Share with everyone' })).toBeInTheDocument()
    expect(callsTo('GET', FLOW_TEMPLATES_PATH)).toHaveLength(2)
    expect(callsTo('GET', FLOW_TEMPLATES_PATH)[1][1]).toEqual({ method: 'GET', headers: AUTH_HEADERS })
  })

  it('says when nothing is shared and you have no flow to share, or when the list cannot be loaded', async () => {
    mockApi({
      [`GET ${FLOW_TEMPLATES_PATH}`]: respond({ templates: [] }),
      [`GET ${FLOWS_PATH}`]: respond({ flows: [] }),
    })

    const { unmount } = render(<AdminFlowTemplates token={TOKEN} onLogout={vi.fn()} />)

    expect(await screen.findByText('Nothing shared yet.')).toBeInTheDocument()
    expect(screen.getByText('Draw a flow in Flows to share it here.')).toBeInTheDocument()

    unmount()

    mockApi({
      [`GET ${FLOW_TEMPLATES_PATH}`]: respond({ error: TEMPLATES_FAILED }, 500),
      [`GET ${FLOWS_PATH}`]: respond({ flows: [] }),
    })

    render(<AdminFlowTemplates token={TOKEN} onLogout={vi.fn()} />)

    expect(await screen.findByText(TEMPLATES_FAILED)).toBeInTheDocument()
  })

  it('keeps the shared flows and their Delete when your own flows cannot be loaded, and says so where you share', async () => {
    const template = {
      id: 'a1b2c3d4',
      name: TEMPLATE_NAME,
      about: TEMPLATE_USE,
      graph: { blocks: [{ id: 'a', type: FLOW_GMAIL_EMAILS_BLOCK }], lines: [] },
    }

    mockApi({
      [`GET ${FLOW_TEMPLATES_PATH}`]: respond({ templates: [template] }),
      [`GET ${FLOWS_PATH}`]: respond({ error: FLOWS_FAILED }, 500),
    })

    render(<AdminFlowTemplates token={TOKEN} onLogout={vi.fn()} />)

    expect(await screen.findByRole('cell', { name: TEMPLATE_USE })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.getByText(FLOWS_FAILED)).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Flow to share' })).not.toBeInTheDocument()
    expect(callsTo('GET', FLOWS_PATH)).toHaveLength(1)
    expect(callsTo('GET', FLOWS_PATH)[0][1].headers).toEqual(AUTH_HEADERS)
  })
})

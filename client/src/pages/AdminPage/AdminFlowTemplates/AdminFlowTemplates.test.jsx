import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminFlowTemplates from './AdminFlowTemplates.jsx'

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

function callsTo(method, path) {
  return global.fetch.mock.calls.filter(
    ([url, options = {}]) => (options.method ?? 'GET') === method && new URL(url, 'http://localhost').pathname === path
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AdminFlowTemplates', () => {
  it('lists the flows shared with everyone and shares another one of yours', async () => {
    const graph = {
      blocks: [
        { id: 'a', type: 'gmail_emails' },
        { id: 'b', type: 'agent' },
      ],
      lines: [],
    }
    const template = { id: 'a1b2c3d4', name: 'Legal replies', about: 'Answers legal emails.', graph }
    const flow = { id: 3, name: 'Ops digest', graph }
    let templates = [template]

    mockApi({
      'GET /api/flows/templates': () => respond({ templates }),
      'GET /api/flows': respond({ flows: [flow] }),
      'POST /api/admin/flow-templates': () => {
        templates = [template, { ...template, id: 'ffffffff', name: 'Ops digest', about: 'Sums up the day.' }]

        return respond({ template: templates[1] }, 201)
      },
    })

    render(<AdminFlowTemplates token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByRole('cell', { name: 'Answers legal emails.' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: '2' })).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Flow to share' }), 'Ops digest')
    await userEvent.type(screen.getByRole('textbox', { name: 'What it does' }), 'Sums up the day.')
    await userEvent.click(screen.getByRole('button', { name: 'Share with everyone' }))

    expect(await screen.findByRole('cell', { name: 'Sums up the day.' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'What it does' })).toHaveValue('')

    const posts = callsTo('POST', '/api/admin/flow-templates')

    expect(posts).toHaveLength(1)
    expect(JSON.parse(posts[0][1].body)).toEqual({ flowId: 3, about: 'Sums up the day.' })
  })

  it('stops sharing a flow once you confirm, and says why sharing failed', async () => {
    const graph = {
      blocks: [
        { id: 'a', type: 'gmail_emails' },
        { id: 'b', type: 'agent' },
      ],
      lines: [],
    }
    const template = { id: 'a1b2c3d4', name: 'Legal replies', about: 'Answers legal emails.', graph }
    const flow = { id: 3, name: 'Ops digest', graph }
    let templates = [template]

    mockApi({
      'GET /api/flows/templates': () => respond({ templates }),
      'GET /api/flows': respond({ flows: [flow] }),
      'DELETE /api/admin/flow-templates/a1b2c3d4': () => {
        templates = []

        return respond({})
      },
      'POST /api/admin/flow-templates': respond({ error: 'Flow not found.' }, 404),
    })

    render(<AdminFlowTemplates token="tok" onLogout={vi.fn()} />)

    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))

    expect(screen.getByText('Stop sharing “Legal replies”?')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Yes, delete' }))

    expect(await screen.findByText('Nothing shared yet.')).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: 'Answers legal emails.' })).not.toBeInTheDocument()
    expect(callsTo('GET', '/api/flows/templates')).toHaveLength(2)

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Flow to share' }), 'Ops digest')
    await userEvent.type(screen.getByRole('textbox', { name: 'What it does' }), 'Sums up the day.')
    await userEvent.click(screen.getByRole('button', { name: 'Share with everyone' }))

    expect(await screen.findByText('Flow not found.')).toBeInTheDocument()
    expect(callsTo('DELETE', '/api/admin/flow-templates/a1b2c3d4')).toHaveLength(1)
  })

  it('says when nothing is shared and you have no flow to share, or when the list cannot be loaded', async () => {
    mockApi({ 'GET /api/flows/templates': respond({ templates: [] }), 'GET /api/flows': respond({ flows: [] }) })

    const { unmount } = render(<AdminFlowTemplates token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('Nothing shared yet.')).toBeInTheDocument()
    expect(screen.getByText('Draw a flow in Flows to share it here.')).toBeInTheDocument()

    unmount()

    mockApi({
      'GET /api/flows/templates': respond({ error: 'Failed to list the templates.' }, 500),
      'GET /api/flows': respond({ flows: [] }),
    })

    render(<AdminFlowTemplates token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByText('Failed to list the templates.')).toBeInTheDocument()
  })

  it('keeps the shared flows and their Delete when your own flows cannot be loaded, and says so where you share', async () => {
    const template = {
      id: 'a1b2c3d4',
      name: 'Legal replies',
      about: 'Answers legal emails.',
      graph: { blocks: [{ id: 'a', type: 'gmail_emails' }], lines: [] },
    }

    mockApi({
      'GET /api/flows/templates': respond({ templates: [template] }),
      'GET /api/flows': respond({ error: 'Failed to list your flows.' }, 500),
    })

    render(<AdminFlowTemplates token="tok" onLogout={vi.fn()} />)

    expect(await screen.findByRole('cell', { name: 'Answers legal emails.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.getByText('Failed to list your flows.')).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Flow to share' })).not.toBeInTheDocument()
    expect(callsTo('GET', '/api/flows')).toHaveLength(1)
    expect(callsTo('GET', '/api/flows')[0][1].headers).toEqual({ Authorization: 'Bearer tok' })
  })
})

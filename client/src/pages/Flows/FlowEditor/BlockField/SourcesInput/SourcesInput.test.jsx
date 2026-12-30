import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SourcesInput from './SourcesInput.jsx'
import { fieldsOf } from '../../../block-fields.js'

const INTEGRATIONS_URL_RE = /\/api\/integrations$/
const FIELD = fieldsOf('agent').find(field => field.key === 'sources')

function respond(body, status = 200) {
  return { ok: status < 400, status, json: async () => body }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('SourcesInput', () => {
  it('lets the agent read every source a person can pick until some are turned off', async () => {
    const onChange = vi.fn()
    const integrations = [
      { id: 'shopify', name: 'Shopify', selectable: true },
      { id: 'notion', name: 'Notion', selectable: true },
      { id: 'web', name: 'Web', selectable: false },
    ]
    global.fetch = vi.fn().mockResolvedValue(respond({ integrations }))

    const { rerender } = render(<SourcesInput field={FIELD} token="tok" onChange={onChange} />)

    expect(screen.getByText('Loading your sources…')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Shopify' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Notion' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Web' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Notion' }))
    rerender(<SourcesInput field={FIELD} value={['integration:shopify']} token="tok" onChange={onChange} />)

    expect(screen.getByRole('button', { name: 'Notion' })).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(screen.getByRole('button', { name: 'Shopify' }))
    await userEvent.click(screen.getByRole('button', { name: 'Notion' }))

    expect(global.fetch).toHaveBeenCalledTimes(1)
    expect(global.fetch).toHaveBeenCalledWith(expect.stringMatching(INTEGRATIONS_URL_RE), {
      method: 'GET',
      headers: { Authorization: 'Bearer tok' },
    })
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenNthCalledWith(1, ['integration:shopify'])
    expect(onChange).toHaveBeenNthCalledWith(2, [])
  })

  it('says why the sources cannot be loaded', async () => {
    global.fetch = vi.fn().mockResolvedValue(respond({ error: 'Failed to load the integrations.' }, 500))

    render(<SourcesInput field={FIELD} token="tok" onChange={vi.fn()} />)

    expect(await screen.findByText('Failed to load the integrations.')).toBeInTheDocument()
  })
})

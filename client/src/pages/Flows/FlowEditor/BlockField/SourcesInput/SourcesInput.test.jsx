import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import SourcesInput from './SourcesInput.jsx'
import { fieldsOf } from '../../../block-fields.js'
import { FLOW_AGENT_BLOCK, FLOW_INTEGRATION_PREFIX } from '../../../../../constants.js'

const SHOPIFY = `${FLOW_INTEGRATION_PREFIX}shopify`

describe('SourcesInput', () => {
  it('lets the agent read every source a person can pick until some are turned off', async () => {
    const sourcesField = fieldsOf(FLOW_AGENT_BLOCK).find(field => field.key === 'sources')
    const onChange = vi.fn()
    const integrations = [
      { id: 'shopify', name: 'Shopify', selectable: true },
      { id: 'notion', name: 'Notion', selectable: true },
      { id: 'web', name: 'Web', selectable: false },
    ]

    const { rerender } = render(
      <SourcesInput field={sourcesField} sources={{ integrations: null, error: null }} onChange={onChange} />
    )

    expect(screen.getByText('Loading your sources…')).toBeInTheDocument()

    rerender(<SourcesInput field={sourcesField} sources={{ integrations, error: null }} onChange={onChange} />)

    expect(screen.getByRole('button', { name: 'Shopify' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Notion' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: 'Web' })).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'Notion' }))

    rerender(
      <SourcesInput
        field={sourcesField}
        value={[SHOPIFY]}
        sources={{ integrations, error: null }}
        onChange={onChange}
      />
    )

    expect(screen.getByRole('button', { name: 'Notion' })).toHaveAttribute('aria-pressed', 'false')

    await userEvent.click(screen.getByRole('button', { name: 'Shopify' }))
    await userEvent.click(screen.getByRole('button', { name: 'Notion' }))

    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenNthCalledWith(1, [SHOPIFY])
    expect(onChange).toHaveBeenNthCalledWith(2, [])
  })

  it('says why the sources cannot be loaded', () => {
    const sourcesField = fieldsOf(FLOW_AGENT_BLOCK).find(field => field.key === 'sources')

    render(
      <SourcesInput
        field={sourcesField}
        sources={{ integrations: null, error: 'Failed to load the integrations.' }}
        onChange={vi.fn()}
      />
    )

    expect(screen.getByText('Failed to load the integrations.')).toBeInTheDocument()
  })
})

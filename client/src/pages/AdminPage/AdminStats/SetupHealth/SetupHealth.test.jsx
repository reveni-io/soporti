import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import SetupHealth from './SetupHealth.jsx'

const ALL_CONFIGURED = {
  llm: true,
  github: true,
  'google-drive': true,
  notion: true,
  helpjuice: true,
  database: true,
  shopify: true,
  sendcloud: true,
  hubspot: true,
  shortcut: true,
  figma: true,
  sentry: true,
  betterstack: true,
  aws: true,
  slack: true,
  'web-search': true,
}

describe('SetupHealth', () => {
  it('renders nothing until the setup status is known', () => {
    const { container } = render(
      <MemoryRouter>
        <SetupHealth setupStatus={null} />
      </MemoryRouter>
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('counts the configured integrations and lists the first ones left with a link to each', () => {
    render(
      <MemoryRouter>
        <SetupHealth setupStatus={{ ...ALL_CONFIGURED, helpjuice: false, figma: false, sendcloud: false }} />
      </MemoryRouter>
    )

    expect(screen.getByText('12 of 15 integrations')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Integrations configured' })).toHaveAttribute('aria-valuenow', '80')
    expect(screen.getByRole('link', { name: 'Set up Helpjuice' })).toHaveAttribute('href', '/admin/helpjuice')
    expect(screen.getByRole('link', { name: 'Set up Sendcloud' })).toHaveAttribute('href', '/admin/sendcloud')
    expect(screen.getByRole('link', { name: 'Set up Figma' })).toHaveAttribute('href', '/admin/figma')
    expect(screen.queryByText(/more not configured/)).not.toBeInTheDocument()
    expect(screen.queryByText(/No model is configured/)).not.toBeInTheDocument()
  })

  it('lists four integrations and counts the rest', () => {
    render(
      <MemoryRouter>
        <SetupHealth setupStatus={{ llm: true }} />
      </MemoryRouter>
    )

    expect(screen.getByText('0 of 15 integrations')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /^Set up / })).toHaveLength(4)
    expect(screen.getByText('and 11 more not configured')).toBeInTheDocument()
  })

  it('warns that the assistant cannot answer without a model', () => {
    render(
      <MemoryRouter>
        <SetupHealth setupStatus={{ ...ALL_CONFIGURED, llm: false }} />
      </MemoryRouter>
    )

    expect(screen.getByText(/No model is configured, so the assistant cannot answer/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Set up the LLM' })).toHaveAttribute('href', '/admin/llm')
    expect(screen.getByText('Every integration is configured.')).toBeInTheDocument()
  })
})

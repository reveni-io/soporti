import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import BotPage from './BotPage.jsx'

describe('BotPage', () => {
  it('shows the title of the page, a link back and its content', () => {
    render(
      <MemoryRouter>
        <BotPage title="Memory" backTo="/bots/3" backLabel="Ticket triager">
          <p>Nothing saved yet.</p>
        </BotPage>
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Memory' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Ticket triager' })).toHaveAttribute('href', '/bots/3')
    expect(screen.getByText('← Ticket triager')).toBeInTheDocument()
    expect(screen.getByText('Nothing saved yet.')).toBeInTheDocument()
  })
})

import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import RoutinesIntro from './RoutinesIntro.jsx'

const BOT = { id: 3, name: 'Ticket triager' }
const OK = { id: 1, paused: false, running: false, lastStatus: 'ok' }
const FAILING = { id: 2, paused: false, running: false, lastStatus: 'error' }

describe('RoutinesIntro', () => {
  it('asks to pick a routine and links to the chat of the bot', () => {
    render(
      <MemoryRouter>
        <RoutinesIntro bot={BOT} routines={[OK]} loading={false} error={null} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'Pick a routine' })).toBeInTheDocument()
    expect(screen.getByText(/New routines are created by asking Ticket triager in the chat\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: "Open Ticket triager's chat" })).toHaveAttribute('href', '/bots/3')
    expect(screen.queryByText(/needs? attention/)).not.toBeInTheDocument()
  })

  it('says how many routines need attention', () => {
    const { rerender } = render(
      <MemoryRouter>
        <RoutinesIntro bot={BOT} routines={[OK, FAILING]} loading={false} error={null} />
      </MemoryRouter>
    )

    expect(screen.getByText('1 routine needs attention')).toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <RoutinesIntro bot={BOT} routines={[FAILING, { ...FAILING, id: 5 }]} loading={false} error={null} />
      </MemoryRouter>
    )

    expect(screen.getByText('2 routines need attention')).toBeInTheDocument()
  })

  it('explains how to get the first routine when there are none', () => {
    render(
      <MemoryRouter>
        <RoutinesIntro bot={BOT} routines={[]} loading={false} error={null} />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: 'No routines yet' })).toBeInTheDocument()
    expect(screen.getByText(/Every weekday at 9:00, summarize the new Sentry issues/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ask Ticket triager in its chat' })).toHaveAttribute('href', '/bots/3')
  })

  it('shows nothing while loading or when the list failed', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <RoutinesIntro bot={BOT} routines={[]} loading error={null} />
      </MemoryRouter>
    )
    expect(container.querySelector('section')).toBeEmptyDOMElement()

    rerender(
      <MemoryRouter>
        <RoutinesIntro bot={BOT} routines={[]} loading={false} error="Failed" />
      </MemoryRouter>
    )
    expect(container.querySelector('section')).toBeEmptyDOMElement()
  })
})

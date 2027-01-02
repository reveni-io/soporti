import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ROUTES } from '../../../../router/constants.js'
import SidebarNav from './SidebarNav.jsx'

const FLOWS_LINK_RE = /^Flows/
const WAITING_FOR_YOU_RE = /waiting for you/

describe('SidebarNav', () => {
  it('opens the artifacts', async () => {
    const onOpenArtifacts = vi.fn()
    const user = userEvent.setup()
    render(<SidebarNav isVideoGenerating={false} onOpenArtifacts={onOpenArtifacts} />, { wrapper: MemoryRouter })

    await user.click(screen.getByRole('button', { name: /^artifacts$/i }))

    expect(onOpenArtifacts).toHaveBeenCalledTimes(1)
  })

  it('links to the scheduled queries and highlights the link while one is open', () => {
    render(
      <MemoryRouter initialEntries={['/schedules/4']}>
        <SidebarNav isVideoGenerating={false} onOpenArtifacts={vi.fn()} />
      </MemoryRouter>
    )

    const link = screen.getByRole('link', { name: 'Scheduled queries' })
    expect(link).toHaveAttribute('href', '/schedules')
    expect(link).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Bots' })).not.toHaveAttribute('aria-current')
  })

  it('links to the analytics dashboard', () => {
    render(<SidebarNav isVideoGenerating={false} onOpenArtifacts={vi.fn()} />, {
      wrapper: MemoryRouter,
    })

    expect(screen.getByRole('link', { name: 'Analytics' })).toHaveAttribute('href', '/analytics')
  })

  it('links to the flows', () => {
    render(<SidebarNav isVideoGenerating={false} onOpenArtifacts={vi.fn()} />, {
      wrapper: MemoryRouter,
    })

    expect(screen.getByRole('link', { name: 'Flows' })).toHaveAttribute('href', ROUTES.FLOWS)
  })

  it('links to the videos without a mark when nothing is being generated', () => {
    render(<SidebarNav isVideoGenerating={false} onOpenArtifacts={vi.fn()} />, {
      wrapper: MemoryRouter,
    })

    expect(screen.getByRole('link', { name: 'Videos' })).toHaveAttribute('href', '/videos')
    expect(screen.queryByRole('img', { name: 'A video is being generated' })).toBeNull()
  })

  it('marks the videos link while a video is being generated', () => {
    render(<SidebarNav isVideoGenerating onOpenArtifacts={vi.fn()} />, {
      wrapper: MemoryRouter,
    })

    expect(screen.getByRole('img', { name: 'A video is being generated' })).toBeInTheDocument()
  })

  it('links to the bots without a mark when no bot has anything new', () => {
    render(<SidebarNav isVideoGenerating={false} onOpenArtifacts={vi.fn()} />, {
      wrapper: MemoryRouter,
    })

    expect(screen.getByRole('link', { name: 'Bots' })).toHaveAttribute('href', '/bots')
    expect(screen.queryByRole('img', { name: 'A bot has something new' })).toBeNull()
  })

  it('marks the bots link when a bot has something new', () => {
    render(<SidebarNav isVideoGenerating={false} hasUnreadBots onOpenArtifacts={vi.fn()} />, {
      wrapper: MemoryRouter,
    })

    expect(screen.getByRole('link', { name: /bots/i })).toContainElement(
      screen.getByRole('img', { name: 'A bot has something new' })
    )
  })

  it('tells it navigated when the bots link is followed', async () => {
    const onNavigate = vi.fn()
    const user = userEvent.setup()
    render(
      <SidebarNav
        isVideoGenerating={false}
        onOpenArtifacts={vi.fn()}

        onNavigate={onNavigate}
      />,
      { wrapper: MemoryRouter }
    )

    await user.click(screen.getByRole('link', { name: 'Bots' }))

    expect(onNavigate).toHaveBeenCalledTimes(1)
  })

  it('highlights the bots link while a bot is open', () => {
    render(
      <MemoryRouter initialEntries={['/bots/3']}>
        <SidebarNav isVideoGenerating={false} onOpenArtifacts={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Bots' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Videos' })).not.toHaveAttribute('aria-current')
  })

  it('links to the wrapped and marks it as new until it is watched', () => {
    const { rerender } = render(
      <MemoryRouter>
        <SidebarNav isVideoGenerating={false} wrappedYear={2031} isWrappedNew onOpenArtifacts={vi.fn()} />
      </MemoryRouter>
    )

    const link = screen.getByRole('link', { name: /^Wrapped 2031/ })
    expect(link).toHaveAttribute('href', '/wrapped')
    expect(within(link).getByText('New')).toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <SidebarNav isVideoGenerating={false} wrappedYear={2031} onOpenArtifacts={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Wrapped 2031' })).toBeInTheDocument()
    expect(screen.queryByText('New')).toBeNull()

    rerender(
      <MemoryRouter>
        <SidebarNav isVideoGenerating={false} onOpenArtifacts={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.queryByRole('link', { name: /Wrapped/ })).toBeNull()
  })

  it('counts what the flows are waiting for next to the flows link', () => {
    const { rerender } = render(
      <MemoryRouter>
        <SidebarNav isVideoGenerating={false} flowAsksWaiting={2} onOpenArtifacts={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: FLOWS_LINK_RE })).toContainElement(
      screen.getByLabelText('2 waiting for you')
    )

    rerender(
      <MemoryRouter>
        <SidebarNav isVideoGenerating={false} onOpenArtifacts={vi.fn()} />
      </MemoryRouter>
    )

    expect(screen.queryByLabelText(WAITING_FOR_YOU_RE)).toBeNull()
  })
})

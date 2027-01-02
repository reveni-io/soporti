import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, generatePath } from 'react-router-dom'
import AdminLayout from './AdminLayout.jsx'
import { ROUTES } from '../../../router/constants.js'

const { NAMED_REVIEW_ID, REVIEW_NAME } = vi.hoisted(() => ({ NAMED_REVIEW_ID: '40', REVIEW_NAME: 'acme/shop#1284' }))
const UNNAMED_REVIEW_ID = '41'
const REVIEWS_SECTION_LABEL = 'PR reviews'
const UNNAMED_REVIEW_LABEL = 'Review'

vi.mock('../AdminStats/AdminStats.jsx', () => ({
  default: ({ setupStatus }) => <div data-testid="admin-stats">{setupStatus ? 'status loaded' : 'no status'}</div>,
}))

vi.mock('../AdminUsers/AdminUsers.jsx', () => ({
  default: () => <div data-testid="admin-users" />,
}))

vi.mock('../AdminAuthentication/AdminAuthentication.jsx', () => ({
  default: () => <div data-testid="admin-authentication" />,
}))

vi.mock('../AdminGuards/AdminGuards.jsx', () => ({
  default: () => <div data-testid="admin-guards" />,
}))

vi.mock('../AdminReviews/ReviewPage/ReviewPage.jsx', async () => {
  const { useEffect } = await import('react')
  const { useParams } = await import('react-router-dom')

  function ReviewPage({ token, onLabel }) {
    const { reviewId } = useParams()

    useEffect(() => onLabel(reviewId === NAMED_REVIEW_ID ? REVIEW_NAME : null), [onLabel, reviewId])

    return <div data-testid="review-page">{token}</div>
  }

  return { default: ReviewPage }
})

vi.mock('../AdminReviews/PullRequestPage/PullRequestPage.jsx', async () => {
  const { useParams } = await import('react-router-dom')

  function PullRequestPage({ token }) {
    const { owner, repo, prNumber } = useParams()

    return <div data-testid="pull-request-page">{`${token} ${owner}/${repo}#${prNumber}`}</div>
  }

  return { default: PullRequestPage }
})

vi.mock('../AdminSentry/AdminSentry.jsx', () => ({
  default: ({ token }) => <div data-testid="admin-sentry">{token}</div>,
}))

const ADMIN = { email: 'boss@x.io', role: 'admin' }
const SETUP_STATUS = { llm: true, github: true, sentry: true, notion: false }

function setupStatusResponse(status) {
  return { ok: true, status: 200, json: async () => ({ status }) }
}

function respondWith(body) {
  return { ok: true, status: 200, json: async () => body }
}

function setupStatusCalls() {
  return global.fetch.mock.calls.filter(([url]) => url.includes('/api/admin/setup-status'))
}

beforeEach(() => {
  global.fetch = vi.fn().mockResolvedValue(setupStatusResponse(SETUP_STATUS))
})

afterEach(() => {
  vi.restoreAllMocks()
  document.documentElement.removeAttribute('data-theme')
  localStorage.clear()
})

describe('AdminLayout', () => {
  it('lands on the dashboard and hands it the setup status once loaded', async () => {
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('status loaded')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Integrations 2/15' })).toBeInTheDocument()
    expect(setupStatusCalls()).toHaveLength(1)
    expect(setupStatusCalls()[0][1].headers.Authorization).toBe('Bearer tok')
  })

  it('opens an integration with its icon, status and a way back to the catalog', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/sentry']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByTestId('admin-sentry')).toHaveTextContent('tok')
    expect(screen.getByRole('heading', { level: 1, name: 'Sentry' })).toBeInTheDocument()
    expect(screen.getByText('Inspect production errors, issues and alerts.')).toBeInTheDocument()
    expect(await screen.findByText('Configured')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Integrations' })).toHaveAttribute('href', '/admin/integrations')
  })

  it('goes from the catalog to an integration and checks the status again on the way', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/admin/integrations']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    await user.click(await screen.findByRole('link', { name: 'Manage Sentry' }))

    expect(await screen.findByTestId('admin-sentry')).toBeInTheDocument()
    await waitFor(() => expect(setupStatusCalls()).toHaveLength(2))
  })

  it('moves the nav marker to the section it switches to', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/admin/stats']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )
    await screen.findByTestId('admin-stats')

    expect(screen.getByRole('link', { name: 'Dashboard' }).querySelector('.admin-sidebar__indicator')).not.toBeNull()

    await user.click(screen.getByRole('link', { name: 'Authentication' }))

    expect(await screen.findByTestId('admin-authentication')).toBeInTheDocument()
    expect(screen.queryByTestId('admin-stats')).not.toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'Authentication' }).querySelector('.admin-sidebar__indicator')
    ).not.toBeNull()
    expect(screen.getByRole('link', { name: 'Dashboard' }).querySelector('.admin-sidebar__indicator')).toBeNull()
    expect(screen.getByRole('heading', { level: 1, name: 'Authentication' })).toBeInTheDocument()
  })

  it('opens the menu as a drawer and closes it with the scrim, escape or a navigation', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/admin/stats']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )
    await screen.findByTestId('admin-stats')
    const sidebar = screen.getByRole('complementary')

    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(sidebar).toHaveClass('admin-sidebar--open')

    await user.click(screen.getByRole('button', { name: 'Close menu' }))
    expect(sidebar).not.toHaveClass('admin-sidebar--open')

    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    await user.keyboard('{Escape}')
    expect(sidebar).not.toHaveClass('admin-sidebar--open')

    await user.click(screen.getByRole('button', { name: 'Open menu' }))
    await user.click(screen.getByRole('link', { name: 'Users' }))
    expect(await screen.findByTestId('admin-users')).toBeInTheDocument()
    expect(sidebar).not.toHaveClass('admin-sidebar--open')
    expect(screen.queryByRole('button', { name: 'Close menu' })).not.toBeInTheDocument()
  })

  it('switches the panel to the dark theme from the top bar', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/admin/stats']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )
    await screen.findByTestId('admin-stats')

    await user.click(screen.getByRole('button', { name: 'Switch to dark theme' }))

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('keeps a labelled way back to the chat and a labelled log out', async () => {
    const onLogout = vi.fn()
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/admin/stats']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={onLogout} />} />
        </Routes>
      </MemoryRouter>
    )
    await screen.findByTestId('admin-stats')

    expect(screen.getByRole('link', { name: 'Go to chat' })).toHaveAttribute('href', '/chat')

    await user.click(screen.getByRole('button', { name: 'Log out' }))

    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('sends the old jev and legal paths to guards and unknown paths to the dashboard', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/jev']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByTestId('admin-guards')).toBeInTheDocument()
    unmount()

    render(
      <MemoryRouter initialEntries={['/admin/nonexistent']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByTestId('admin-stats')).toBeInTheDocument()
  })

  it('opens a review inside PR reviews with its own heading and its name in the breadcrumb', async () => {
    render(
      <MemoryRouter initialEntries={[generatePath(ROUTES.ADMIN_REVIEW, { reviewId: NAMED_REVIEW_ID })]}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByTestId('review-page')).toHaveTextContent('tok')
    expect(screen.queryByRole('heading', { level: 1, name: REVIEWS_SECTION_LABEL })).not.toBeInTheDocument()
    expect(screen.getByText(REVIEW_NAME)).toHaveAttribute('aria-current', 'page')
    expect(
      within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByRole('link', { name: REVIEWS_SECTION_LABEL })
    ).toHaveAttribute('href', ROUTES.ADMIN_REVIEWS)
  })

  it('names a review that has not loaded yet as a review, with the way back to PR reviews', async () => {
    render(
      <MemoryRouter initialEntries={[generatePath(ROUTES.ADMIN_REVIEW, { reviewId: UNNAMED_REVIEW_ID })]}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    const breadcrumb = within(await screen.findByRole('navigation', { name: 'Breadcrumb' }))

    expect(await screen.findByTestId('review-page')).toBeInTheDocument()
    expect(breadcrumb.getAllByRole('listitem').map(crumb => crumb.textContent)).toEqual([
      'Admin',
      REVIEWS_SECTION_LABEL,
      UNNAMED_REVIEW_LABEL,
    ])
    expect(breadcrumb.getByText(UNNAMED_REVIEW_LABEL)).toHaveAttribute('aria-current', 'page')
    expect(breadcrumb.getByRole('link', { name: REVIEWS_SECTION_LABEL })).toHaveAttribute('href', ROUTES.ADMIN_REVIEWS)
  })

  it('opens a pull request by its repository and number inside PR reviews, named as one until it loads', async () => {
    render(
      <MemoryRouter
        initialEntries={[generatePath(ROUTES.ADMIN_PULL_REQUEST, { owner: 'acme', repo: 'shop', prNumber: '1284' })]}
      >
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    const breadcrumb = within(await screen.findByRole('navigation', { name: 'Breadcrumb' }))

    expect(await screen.findByTestId('pull-request-page')).toHaveTextContent('tok acme/shop#1284')
    expect(screen.queryByTestId('review-page')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 1, name: REVIEWS_SECTION_LABEL })).not.toBeInTheDocument()
    expect(breadcrumb.getAllByRole('listitem').map(crumb => crumb.textContent)).toEqual([
      'Admin',
      REVIEWS_SECTION_LABEL,
      'Pull request',
    ])
  })

  it('tells in the menu how many pull requests need attention, asked again on every section', async () => {
    const user = userEvent.setup()
    const counts = [2, 1]

    global.fetch = vi.fn(async url => {
      if (url.includes('/api/admin/reviews/attention')) return respondWith({ count: counts.shift() })

      return setupStatusResponse(SETUP_STATUS)
    })

    render(
      <MemoryRouter initialEntries={['/admin/stats']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('link', { name: 'PR reviews 2 pull requests need attention' })).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Authentication' }))

    expect(await screen.findByRole('link', { name: 'PR reviews 1 pull request needs attention' })).toBeInTheDocument()
  })

  it('keeps in the menu the count of the list it shows over one asked for before', async () => {
    let resolveAttentionRequest

    global.fetch = vi.fn(url => {
      if (url.includes('/api/admin/reviews/attention')) {
        return new Promise(resolve => {
          resolveAttentionRequest = resolve
        })
      }
      if (url.includes('/api/admin/reviews/activity')) {
        return respondWith({ now: '2027-01-01T12:00:00.000Z', webhookConfigured: true, running: [], waiting: [] })
      }
      if (url.includes('/api/admin/reviews?')) {
        return respondWith({
          now: '2027-01-01T12:00:00.000Z',
          pullRequests: [],
          counts: { open: 0, attention: 4, closed: 0, all: 0 },
          total: 0,
          page: 1,
          pageSize: 20,
          repos: [],
        })
      }

      return setupStatusResponse(SETUP_STATUS)
    })

    render(
      <MemoryRouter initialEntries={['/admin/reviews']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('link', { name: 'PR reviews 4 pull requests need attention' })).toBeInTheDocument()

    await act(async () => resolveAttentionRequest(respondWith({ count: 5 })))

    expect(screen.getByRole('link', { name: 'PR reviews 4 pull requests need attention' })).toBeInTheDocument()
  })

  it('still renders every section when the setup status cannot be read', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({ error: 'boom' }) })

    render(
      <MemoryRouter initialEntries={['/admin/integrations']}>
        <Routes>
          <Route path="/admin/*" element={<AdminLayout token="tok" user={ADMIN} onLogout={vi.fn()} />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByRole('link', { name: 'Manage Sentry' })).toBeInTheDocument()
    await waitFor(() => expect(setupStatusCalls()).toHaveLength(1))
    expect(screen.getByRole('link', { name: 'Integrations' })).toBeInTheDocument()
    expect(screen.queryByText('Configured')).not.toBeInTheDocument()
  })
})

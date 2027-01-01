import { describe, it, expect, vi } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import Router from './Router.jsx'

vi.mock('../pages/Chat/Chat.jsx', async () => {
  const { useState } = await import('react')
  const { Link } = await import('react-router-dom')

  function ChatStub({ initialQuestion }) {
    const [clicks, setClicks] = useState(0)

    return (
      <>
        <div data-testid="chat-page">{initialQuestion}</div>
        <button onClick={() => setClicks(count => count + 1)}>Clicked {clicks}</button>
        <Link to="/chat">To chat</Link>
        <Link to="/bots">To bots</Link>
        <Link to="/bots/7">To bot</Link>
      </>
    )
  }

  return { default: ChatStub }
})
vi.mock('../pages/Landing/Landing.jsx', () => ({
  default: () => <div data-testid="landing-page" />,
}))
vi.mock('../pages/LoginPage/LoginPage.jsx', () => ({
  default: () => <div data-testid="login-page" />,
}))
vi.mock('../pages/AdminPage/AdminPage.jsx', () => ({
  default: () => <div data-testid="admin-page" />,
}))
vi.mock('../pages/SharedView/SharedView.jsx', () => ({
  default: ({ shareId }) => <div data-testid="shared-view">{shareId}</div>,
}))
vi.mock('../pages/OAuthConsent/OAuthConsent.jsx', () => ({
  default: () => <div data-testid="oauth-consent-page" />,
}))
vi.mock('../pages/Lmstfy/Lmstfy.jsx', () => ({
  default: () => <div data-testid="lmstfy-page" />,
}))
vi.mock('../pages/ArtifactView/ArtifactView.jsx', () => ({
  default: ({ id }) => <div data-testid="artifact-view">{id}</div>,
}))
vi.mock('../pages/SharedArtifact/SharedArtifact.jsx', () => ({
  default: ({ shareId }) => <div data-testid="shared-artifact">{shareId}</div>,
}))
vi.mock('../pages/Videos/Videos.jsx', () => ({
  default: () => <div data-testid="videos-page" />,
}))
vi.mock('../pages/VideoStudio/VideoStudio.jsx', () => ({
  default: ({ id }) => <div data-testid="video-studio">{id}</div>,
}))
vi.mock('../pages/VideoBrief/VideoBrief.jsx', () => ({
  default: ({ videoId }) => <div data-testid="video-brief">{videoId}</div>,
}))
vi.mock('../pages/Analytics/Analytics.jsx', () => ({
  default: ({ dashboardId }) => <div data-testid="analytics-page">{dashboardId}</div>,
}))
vi.mock('../pages/Flows/Flows.jsx', () => ({
  default: function Flows({ flowId, askId, view }) {
    return (
      <div data-testid="flows-page">
        {flowId}
        {askId}
        {view}
      </div>
    )
  },
}))
vi.mock('../pages/Wrapped/Wrapped.jsx', () => ({
  default: () => <div data-testid="wrapped-page" />,
}))
vi.mock('../common/ImpersonationBanner/ImpersonationBanner.jsx', () => ({ default: () => null }))
vi.mock('../common/AuthGate/AuthGate.jsx', () => ({
  default: ({ children }) => <div data-testid="auth-gate">{children}</div>,
}))

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Router />
    </MemoryRouter>
  )
}

describe('Router', () => {
  it('renders the login page at /login', () => {
    renderAt('/login')
    expect(screen.getByTestId('login-page')).toBeInTheDocument()
  })

  it('renders the chat page at /chat', () => {
    renderAt('/chat')
    expect(screen.getByTestId('chat-page')).toBeInTheDocument()
  })

  it('hands the chat page the question the link carries', () => {
    renderAt('/chat?q=why%20did%20that%20refund%20fail%3F')
    expect(screen.getByTestId('chat-page')).toHaveTextContent('why did that refund fail?')
  })

  it('renders the chat page with no question when the link carries none', () => {
    renderAt('/chat')
    expect(screen.getByTestId('chat-page')).toBeEmptyDOMElement()
  })

  it('renders the chat page at /bots', () => {
    renderAt('/bots')
    expect(screen.getByTestId('chat-page')).toBeInTheDocument()
  })

  it('renders the chat page at /bots/:botId', () => {
    renderAt('/bots/7')
    expect(screen.getByTestId('chat-page')).toBeInTheDocument()
  })

  it('renders the chat page at /bots/:botId/memory', () => {
    renderAt('/bots/7/memory')
    expect(screen.getByTestId('chat-page')).toBeInTheDocument()
  })

  it('renders the chat page at /bots/:botId/skills', () => {
    renderAt('/bots/7/skills')
    expect(screen.getByTestId('chat-page')).toBeInTheDocument()
  })

  it('renders the chat page for one skill of a bot', () => {
    renderAt('/bots/7/skills/disputes-summary')
    expect(screen.getByTestId('chat-page')).toBeInTheDocument()
  })

  it('renders the chat page for the routines of a bot', () => {
    renderAt('/bots/7/routines')
    expect(screen.getByTestId('chat-page')).toBeInTheDocument()
  })

  it('renders the chat page for one routine of a bot', () => {
    renderAt('/bots/7/routines/3')
    expect(screen.getByTestId('chat-page')).toBeInTheDocument()
  })

  it('keeps the same chat page mounted while moving between the chat, the bots and a bot', async () => {
    const user = userEvent.setup()
    renderAt('/chat')

    await user.click(screen.getByRole('button', { name: 'Clicked 0' }))
    await user.click(screen.getByRole('link', { name: 'To bot' }))
    await user.click(screen.getByRole('link', { name: 'To bots' }))
    await user.click(screen.getByRole('link', { name: 'To chat' }))

    expect(screen.getByRole('button', { name: 'Clicked 1' })).toBeInTheDocument()
  })

  it('renders the public lmstfy page at /lmstfy', () => {
    renderAt('/lmstfy?q=how%20do%20refunds%20work')
    expect(screen.getByTestId('lmstfy-page')).toBeInTheDocument()
  })

  it('renders the admin page at /admin', () => {
    renderAt('/admin')
    expect(screen.getByTestId('admin-page')).toBeInTheDocument()
  })

  it('renders the consent page at /oauth/consent', () => {
    renderAt('/oauth/consent?client_id=cid')
    expect(screen.getByTestId('oauth-consent-page')).toBeInTheDocument()
  })

  it('renders the admin page on admin sub-routes', () => {
    renderAt('/admin/users')
    expect(screen.getByTestId('admin-page')).toBeInTheDocument()
  })

  it('renders the shared view for a hex share id', () => {
    renderAt('/share/abc123')
    expect(screen.getByTestId('shared-view')).toHaveTextContent('abc123')
  })

  it('falls back to the landing page for a non-hex share id', () => {
    renderAt('/share/not-hex!')
    expect(screen.getByTestId('landing-page')).toBeInTheDocument()
    expect(screen.queryByTestId('shared-view')).toBeNull()
  })

  it('renders the artifact view for a numeric id', () => {
    renderAt('/artifacts/3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601')
    expect(screen.getByTestId('artifact-view')).toHaveTextContent('3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601')
  })

  it('falls back to the landing page for a non-numeric artifact id', () => {
    renderAt('/artifacts/nope')
    expect(screen.getByTestId('landing-page')).toBeInTheDocument()
    expect(screen.queryByTestId('artifact-view')).toBeNull()
  })

  it('renders the public shared artifact for a 32-char hex share id', () => {
    const shareId = 'a'.repeat(32)
    renderAt(`/a/${shareId}`)
    expect(screen.getByTestId('shared-artifact')).toHaveTextContent(shareId)
  })

  it('falls back to the landing page for a malformed artifact share id', () => {
    renderAt('/a/short')
    expect(screen.getByTestId('landing-page')).toBeInTheDocument()
    expect(screen.queryByTestId('shared-artifact')).toBeNull()
  })

  it('renders the videos page behind the sign-in gate at /videos', () => {
    renderAt('/videos')
    expect(screen.getByTestId('auth-gate')).toContainElement(screen.getByTestId('videos-page'))
  })

  it('renders the wrapped behind the sign-in gate at /wrapped', () => {
    renderAt('/wrapped')
    expect(screen.getByTestId('auth-gate')).toContainElement(screen.getByTestId('wrapped-page'))
  })

  it('renders the video studio behind the sign-in gate for a uuid', () => {
    renderAt('/videos/3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601')
    expect(screen.getByTestId('auth-gate')).toContainElement(screen.getByTestId('video-studio'))
    expect(screen.getByTestId('video-studio')).toHaveTextContent('3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601')
  })

  it('renders the brief of a new video behind the sign-in gate at /videos/new', () => {
    renderAt('/videos/new')
    expect(screen.getByTestId('auth-gate')).toContainElement(screen.getByTestId('video-brief'))
    expect(screen.queryByTestId('landing-page')).toBeNull()
  })

  it('falls back to the landing page for a video id that is not a uuid', () => {
    renderAt('/videos/42')
    expect(screen.getByTestId('landing-page')).toBeInTheDocument()
    expect(screen.queryByTestId('video-studio')).toBeNull()
  })

  it('renders the brief of a video behind the sign-in gate for a uuid', () => {
    renderAt('/videos/3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601/brief')

    expect(screen.getByTestId('auth-gate')).toContainElement(screen.getByTestId('video-brief'))
    expect(screen.getByTestId('video-brief')).toHaveTextContent('3f2a1b4c-5d6e-4f70-8a91-b2c3d4e5f601')
  })

  it('falls back to the landing page for the brief of a video id that is not a uuid', () => {
    renderAt('/videos/42/brief')

    expect(screen.getByTestId('landing-page')).toBeInTheDocument()
    expect(screen.queryByTestId('video-brief')).toBeNull()
  })

  it('renders the analytics page behind the sign-in gate at /analytics, with no dashboard picked', () => {
    renderAt('/analytics')
    expect(screen.getByTestId('auth-gate')).toContainElement(screen.getByTestId('analytics-page'))
    expect(screen.getByTestId('analytics-page')).toBeEmptyDOMElement()
  })

  it('renders the dashboard of the link behind the sign-in gate for a uuid', () => {
    renderAt('/analytics/5b0c9d1e-2f3a-4b4c-8d5e-6f7a8b9c0d1e')
    expect(screen.getByTestId('auth-gate')).toContainElement(screen.getByTestId('analytics-page'))
    expect(screen.getByTestId('analytics-page')).toHaveTextContent('5b0c9d1e-2f3a-4b4c-8d5e-6f7a8b9c0d1e')
  })

  it('treats a dashboard id that is not a uuid like the analytics page with no dashboard picked', () => {
    renderAt('/analytics/42')
    expect(screen.getByTestId('auth-gate')).toContainElement(screen.getByTestId('analytics-page'))
    expect(screen.getByTestId('analytics-page')).toBeEmptyDOMElement()
  })

  it('renders the flows behind the sign-in gate, with the flow of the link when its id is a number', () => {
    renderAt('/flows/3')
    expect(screen.getByTestId('auth-gate')).toContainElement(screen.getByTestId('flows-page'))
    expect(screen.getByTestId('flows-page')).toHaveTextContent('3')
  })

  it('renders the runs of the flow of the link', () => {
    renderAt('/flows/3/runs')
    expect(screen.getByTestId('flows-page')).toHaveTextContent('3runs')
  })

  it('renders the question a flow asks', () => {
    renderAt('/flows/asks/5')
    expect(screen.getByTestId('flows-page')).toHaveTextContent('5ask')
  })

  it('renders the list of flows for a flow id that is not a number', () => {
    renderAt('/flows/abc')
    expect(screen.getByTestId('flows-page')).toBeEmptyDOMElement()
  })

  it('renders the landing page at the root', () => {
    renderAt('/')
    expect(screen.getByTestId('landing-page')).toBeInTheDocument()
  })

  it('renders the landing page for unknown paths', () => {
    renderAt('/nope/nothing-here')
    expect(screen.getByTestId('landing-page')).toBeInTheDocument()
  })

  it('opens the page a notification points to when the service worker asks', () => {
    const serviceWorker = new EventTarget()
    Object.defineProperty(navigator, 'serviceWorker', { value: serviceWorker, configurable: true })
    render(
      <MemoryRouter initialEntries={['/']}>
        <Router />
      </MemoryRouter>
    )

    act(() => {
      serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'soporti:navigate', url: '/videos' } }))
    })
    delete navigator.serviceWorker

    expect(screen.getByTestId('videos-page')).toBeInTheDocument()
  })
})

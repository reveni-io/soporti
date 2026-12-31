import { describe, it, expect, vi, beforeEach, onTestFinished } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom'
import Chat from './Chat.jsx'

function shareCalls() {
  return global.fetch.mock.calls.filter(call => String(call[0]).includes('/api/share'))
}

vi.mock('../../hooks/useAuth/useAuth.js', () => ({
  useAuth: vi.fn(),
}))

vi.mock('./hooks/useChat/useChat.js', () => ({
  useChat: vi.fn(),
}))

vi.mock('../../hooks/useAuthMethods/useAuthMethods.js', () => ({
  useAuthMethods: vi.fn(() => ({ google: true, password: true })),
}))

vi.mock('../../hooks/useSkills/useSkills.js', () => ({
  useSkills: vi.fn(() => ({ skills: [], loading: false, error: null, reload: vi.fn() })),
}))

vi.mock('./Sidebar/Sidebar.jsx', () => ({
  default: ({
    onNewChat,
    onLogout,
    onToggleSource,
    onSelectProfile,
    isOpen,
    isCollapsed,
    onClose,
    onCollapse,
    user,
    activeConversations,
    conversationsReloadKey,
    selectedConversationId,
    hasUnreadBots,
    onLoadConversation,
  }) => (
    <div data-testid="sidebar" data-open={isOpen} data-collapsed={isCollapsed}>
      <span data-testid="has-unread-bots">{String(hasUnreadBots)}</span>
      <button onClick={() => onLoadConversation('conv-1')}>Load Conversation</button>
      <span data-testid="sidebar-user">{user?.email}</span>
      <span data-testid="active-conversations">{JSON.stringify(activeConversations)}</span>
      <span data-testid="conversations-reload-key">{conversationsReloadKey}</span>
      <span data-testid="selected-conversation">{selectedConversationId}</span>
      <button onClick={onNewChat}>New Chat</button>
      <button onClick={onLogout}>Logout</button>
      <button onClick={() => onToggleSource('org/app')}>Toggle Source</button>
      <button onClick={() => onSelectProfile('tech')}>Set Tech</button>
      <button onClick={onClose}>Close Sidebar</button>
      <button onClick={onCollapse}>Collapse Sidebar</button>
    </div>
  ),
}))

vi.mock('./SchedulesView/SchedulesView.jsx', () => ({
  default: ({ defaultProfile, onOpenConversation }) => (
    <div data-testid="schedules-view">
      <span data-testid="schedules-profile">{defaultProfile}</span>
      <button onClick={() => onOpenConversation('conv-9')}>Open Run</button>
    </div>
  ),
}))

vi.mock('./ChatPanel/ChatPanel.jsx', () => ({
  default: ({
    messages,
    onSend,
    onShare,
    onOpenSidebar,
    isSidebarCollapsed,
    onExpandSidebar,
    initialQuestion,
    bot,
    onOpenRoutines,
    onOpenMemory,
    onOpenSkills,
    onEditBot,
    onBackToBots,
    isShared,
    onSharedContentRead,
    onNewChat,
    sourcesLabel,
    onOpenSources,
    onStartVoice,
    bots,
  }) => (
    <div data-testid="chat" data-sidebar-collapsed={isSidebarCollapsed}>
      <span data-testid="chat-bots">{bots.map(candidate => candidate.name).join(',')}</span>
      <button onClick={() => onSend('ask @Release notes', { mentions: [{ botId: 4, name: 'Release notes' }] })}>
        Send Mention
      </button>
      {onStartVoice && <button onClick={onStartVoice}>Start Voice</button>}
      <span data-testid="sources-label">{sourcesLabel}</span>
      {onOpenSources && <button onClick={onOpenSources}>Open Sources</button>}
      <button onClick={onNewChat}>Topbar New Chat</button>
      <span data-testid="chat-shared">{String(isShared)}</span>
      <button onClick={onSharedContentRead}>Shared Content Read</button>
      <span data-testid="chat-bot">{bot?.name}</span>
      <button onClick={onOpenRoutines}>Open Routines</button>
      <button onClick={onOpenMemory}>Open Memory</button>
      <button onClick={onOpenSkills}>Open Skills</button>
      <button onClick={onEditBot}>Edit Bot</button>
      <button onClick={onBackToBots}>Back To Bots</button>
      <span data-testid="msg-count">{messages.length}</span>
      <span data-testid="initial-question">{initialQuestion}</span>
      <button onClick={() => onSend('hello')}>Send</button>
      <button onClick={onShare}>Share</button>
      <button onClick={onOpenSidebar}>Open Sidebar</button>
      <button onClick={onExpandSidebar}>Expand Sidebar</button>
    </div>
  ),
}))

vi.mock('./SourcesSheet/SourcesSheet.jsx', () => ({
  default: ({ selectedSources, selectedProfile, onToggleSource, onSelectProfile, repos, onClose }) => (
    <div data-testid="sources-sheet">
      <span data-testid="sheet-sources">{selectedSources.join(',')}</span>
      <span data-testid="sheet-profile">{selectedProfile}</span>
      <span data-testid="sheet-repos-loading">{String(repos.loading)}</span>
      <button onClick={() => onToggleSource('org/app')}>Sheet Toggle Source</button>
      <button onClick={() => onSelectProfile('tech')}>Sheet Set Tech</button>
      <button onClick={onClose}>Close Sources</button>
    </div>
  ),
}))

const voiceSession = { start: vi.fn(), end: vi.fn(), phase: 'idle' }

vi.mock('./hooks/useVoiceConversation/useVoiceConversation.js', () => ({
  useVoiceConversation: vi.fn(() => voiceSession),
}))

vi.mock('./VoiceMode/VoiceMode.jsx', () => ({
  default: ({ avatarVersion, title, messages, isLoading, onOpenArtifact, onClose }) => (
    <div
      data-testid="voice-mode"
      data-avatar={avatarVersion ?? ''}
      data-title={title ?? ''}
      data-messages={messages.length}
      data-loading={String(isLoading)}
    >
      <button onClick={() => onOpenArtifact('art-1')}>Open Voice Artifact</button>
      <button onClick={onClose}>End Voice</button>
    </div>
  ),
}))

vi.mock('../../common/Login/Login.jsx', () => ({
  default: ({ onLogin, error }) => (
    <div data-testid="login">
      <button onClick={() => onLogin('google-credential')}>Login</button>
      {error && <span>{error}</span>}
    </div>
  ),
}))

vi.mock('../../common/ShareModal/ShareModal.jsx', () => ({
  default: ({ url, onClose }) => (
    <div data-testid="share-modal">
      <span>{url}</span>
      <button onClick={onClose}>Close</button>
    </div>
  ),
}))

import { useAuth } from '../../hooks/useAuth/useAuth.js'
import { useChat } from './hooks/useChat/useChat.js'
import { useVoiceConversation } from './hooks/useVoiceConversation/useVoiceConversation.js'

describe('Chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    try {
      localStorage.clear()
    } catch {}
  })

  it('renders Login when not authenticated', () => {
    useAuth.mockReturnValue({
      token: null,
      isAuthenticated: false,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    render(<Chat />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('login')).toBeInTheDocument()
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument()
  })

  it('renders Sidebar and Chat when authenticated', () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    render(<Chat />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('sidebar')).toBeInTheDocument()
    expect(screen.getByTestId('chat')).toBeInTheDocument()
    expect(screen.queryByTestId('login')).not.toBeInTheDocument()
  })

  it('hands the chat panel the question it was opened with', () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    render(<Chat initialQuestion="why did that refund fail?" />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('initial-question')).toHaveTextContent('why did that refund fail?')
  })

  it('shows the scheduled queries page on its route, with the selected profile as the default', async () => {
    const user = userEvent.setup()
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    render(
      <MemoryRouter initialEntries={['/schedules/4']}>
        <Chat />
      </MemoryRouter>
    )
    await user.click(screen.getByText('Set Tech'))

    expect(screen.getByTestId('schedules-view')).toBeInTheDocument()
    expect(screen.getByTestId('schedules-profile')).toHaveTextContent('tech')
    expect(screen.queryByTestId('chat')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Bots' })).not.toBeInTheDocument()
  })

  it('opens the answer of a scheduled run in the chat', async () => {
    const user = userEvent.setup()
    const loadConversation = vi.fn()
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
      loadConversation,
    })

    function CurrentPath() {
      return <span data-testid="current-path">{useLocation().pathname}</span>
    }

    render(
      <MemoryRouter initialEntries={['/schedules/4']}>
        <Chat />
        <CurrentPath />
      </MemoryRouter>
    )
    await user.click(screen.getByText('Open Run'))

    expect(loadConversation).toHaveBeenCalledTimes(1)
    expect(loadConversation).toHaveBeenCalledWith('conv-9')
    expect(screen.getByTestId('current-path')).toHaveTextContent('/chat')
    expect(screen.queryByTestId('schedules-view')).not.toBeInTheDocument()
    expect(screen.getByTestId('chat')).toBeInTheDocument()
  })

  it('shows auth error in Login', () => {
    useAuth.mockReturnValue({
      token: null,
      isAuthenticated: false,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: 'Bad credentials',
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    render(<Chat />, { wrapper: MemoryRouter })
    expect(screen.getByText('Bad credentials')).toBeInTheDocument()
  })

  it('sends message with selected sources and profile', async () => {
    const sendMessage = vi.fn()
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage,
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    const user = userEvent.setup()
    render(<Chat />, { wrapper: MemoryRouter })

    await user.click(screen.getByText('Toggle Source'))
    await user.click(screen.getByText('Send'))

    expect(sendMessage).toHaveBeenCalledWith('hello', {
      selectedSources: ['org/app'],
      profile: 'support',
      skills: [],
      attachments: [],
      mentions: [],
    })
  })

  it('starts a new chat on New Chat', async () => {
    const newChat = vi.fn()
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat,
    })

    const user = userEvent.setup()
    render(<Chat />, { wrapper: MemoryRouter })
    await user.click(screen.getByText('New Chat'))
    expect(newChat).toHaveBeenCalled()
  })

  it('shows share modal after sharing', async () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [{ role: 'user', content: 'hi' }],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
      sessionId: 'a3bb189e-8bf9-4888-9912-ace4e6543002',
    })

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ shareId: 'abc', url: '/share/abc' }),
    })

    const user = userEvent.setup()
    render(<Chat />, { wrapper: MemoryRouter })
    await user.click(screen.getByText('Share'))

    await waitFor(() => {
      expect(screen.getByTestId('share-modal')).toBeInTheDocument()
    })
  })

  it('stores profile in localStorage when changed', async () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    const user = userEvent.setup()
    render(<Chat />, { wrapper: MemoryRouter })
    await user.click(screen.getByText('Set Tech'))
    expect(localStorage.getItem('selectedProfile')).toBe('tech')
  })

  it('sends message with updated profile after profile change', async () => {
    const sendMessage = vi.fn()
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage,
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    const user = userEvent.setup()
    render(<Chat />, { wrapper: MemoryRouter })
    await user.click(screen.getByText('Set Tech'))
    await user.click(screen.getByText('Send'))
    expect(sendMessage).toHaveBeenCalledWith('hello', {
      selectedSources: ['yolo'],
      profile: 'tech',
      skills: [],
      attachments: [],
      mentions: [],
    })
  })

  it('posts the conversationId on every share', async () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [{ role: 'user', content: 'hi' }],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
      sessionId: 'a3bb189e-8bf9-4888-9912-ace4e6543002',
    })

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ shareId: 'abc', url: '/share/abc' }),
    })

    const user = userEvent.setup()
    render(<Chat />, { wrapper: MemoryRouter })

    await user.click(screen.getByText('Share'))
    await waitFor(() => {
      expect(screen.getByTestId('share-modal')).toBeInTheDocument()
    })

    await user.click(screen.getByText('Close'))

    await user.click(screen.getByText('Share'))
    await waitFor(() => {
      expect(shareCalls()).toHaveLength(2)
    })
    for (const call of shareCalls()) {
      const body = JSON.parse(call[1].body)
      expect(body).toEqual({ conversationId: 'a3bb189e-8bf9-4888-9912-ace4e6543002' })
    }
  })

  it('does not call the share endpoint when no conversation exists yet', async () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [{ role: 'user', content: 'hi' }],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
      sessionId: null,
    })

    global.fetch = vi.fn()

    const user = userEvent.setup()
    render(<Chat />, { wrapper: MemoryRouter })
    await user.click(screen.getByText('Share'))

    expect(shareCalls()).toHaveLength(0)
    expect(screen.queryByTestId('share-modal')).not.toBeInTheDocument()
  })

  it('handles share error gracefully', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [{ role: 'user', content: 'hi' }],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
      sessionId: 'a3bb189e-8bf9-4888-9912-ace4e6543002',
    })

    global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 })

    const user = userEvent.setup()
    render(<Chat />, { wrapper: MemoryRouter })
    await user.click(screen.getByText('Share'))

    await waitFor(() => {
      expect(consoleSpy).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('share-modal')).not.toBeInTheDocument()
    consoleSpy.mockRestore()
  })

  it('opens sidebar overlay when Open Sidebar is clicked', async () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    const user = userEvent.setup()
    const { container } = render(<Chat />, { wrapper: MemoryRouter })
    expect(container.querySelector('.chat-page__overlay--visible')).toBeNull()

    await user.click(screen.getByText('Open Sidebar'))

    expect(container.querySelector('.chat-page__overlay--visible')).toBeTruthy()
    expect(screen.getByTestId('sidebar').dataset.open).toBe('true')
  })

  it('summarizes the sources and profile for the composer and changes them from the sources sheet', async () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })
    const user = userEvent.setup()

    render(<Chat />, { wrapper: MemoryRouter })
    expect(screen.getByTestId('sources-label')).toHaveTextContent('Auto · Support')
    expect(screen.queryByTestId('sources-sheet')).not.toBeInTheDocument()

    await user.click(screen.getByText('Open Sources'))
    expect(screen.getByTestId('sheet-sources')).toHaveTextContent('yolo')
    expect(screen.getByTestId('sheet-profile')).toHaveTextContent('support')

    await user.click(screen.getByText('Sheet Toggle Source'))
    await user.click(screen.getByText('Sheet Set Tech'))
    expect(screen.getByTestId('sources-label')).toHaveTextContent('app · Tech')

    await user.click(screen.getByText('Close Sources'))
    expect(screen.queryByTestId('sources-sheet')).not.toBeInTheDocument()
  })

  it('closes the sidebar when a new chat starts from the chat panel', async () => {
    const newChat = vi.fn()
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat,
    })
    const user = userEvent.setup()

    render(<Chat />, { wrapper: MemoryRouter })
    await user.click(screen.getByText('Open Sidebar'))
    await user.click(screen.getByText('Topbar New Chat'))

    expect(newChat).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('sidebar').dataset.open).toBe('false')
  })

  it('closes sidebar when Close Sidebar button is clicked', async () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    const user = userEvent.setup()
    const { container } = render(<Chat />, { wrapper: MemoryRouter })

    await user.click(screen.getByText('Open Sidebar'))
    expect(container.querySelector('.chat-page__overlay--visible')).toBeTruthy()

    await user.click(screen.getByText('Close Sidebar'))
    expect(container.querySelector('.chat-page__overlay--visible')).toBeNull()
    expect(screen.getByTestId('sidebar').dataset.open).toBe('false')
  })

  it('closes sidebar when overlay is clicked', async () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    const user = userEvent.setup()
    const { container } = render(<Chat />, { wrapper: MemoryRouter })

    await user.click(screen.getByText('Open Sidebar'))
    const overlay = container.querySelector('.chat-page__overlay--visible')
    expect(overlay).toBeTruthy()

    await user.click(overlay)
    expect(container.querySelector('.chat-page__overlay--visible')).toBeNull()
    expect(screen.getByTestId('sidebar').dataset.open).toBe('false')
  })
  it('collapses the sidebar and remembers it', async () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    const user = userEvent.setup()
    render(<Chat />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('sidebar').dataset.collapsed).toBe('false')

    await user.click(screen.getByText('Collapse Sidebar'))

    expect(screen.getByTestId('sidebar').dataset.collapsed).toBe('true')
    expect(screen.getByTestId('chat').dataset.sidebarCollapsed).toBe('true')
    expect(localStorage.getItem('sidebarCollapsed')).toBe('true')
  })

  it('expands the collapsed sidebar from the chat panel', async () => {
    localStorage.setItem('sidebarCollapsed', 'true')
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    const user = userEvent.setup()
    render(<Chat />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('sidebar').dataset.collapsed).toBe('true')

    await user.click(screen.getByText('Expand Sidebar'))

    expect(screen.getByTestId('sidebar').dataset.collapsed).toBe('false')
    expect(screen.getByTestId('chat').dataset.sidebarCollapsed).toBe('false')
    expect(localStorage.getItem('sidebarCollapsed')).toBe('false')
  })

  it('tells the sidebar who is signed in', () => {
    useAuth.mockReturnValue({
      token: 'tok',
      user: { name: 'Ada Lovelace', email: 'ada@example.com' },
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
    })

    render(<Chat />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('sidebar-user').textContent).toBe('ada@example.com')
  })

  it('feeds the sidebar every in-flight conversation', () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    const activeConversations = [
      { id: 'a3bb189e-8bf9-4888-9912-ace4e6543002', title: 'Why did the payout fail?', isStreaming: true },
      { id: 'b4cc290f-9cf0-4999-8823-bdf5f7654113', title: 'How does auth work?', isStreaming: false },
    ]
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
      activeConversations,
      completedRuns: 0,
      sessionId: null,
    })

    render(<Chat />, { wrapper: MemoryRouter })

    expect(JSON.parse(screen.getByTestId('active-conversations').textContent)).toEqual(activeConversations)
  })

  it('tells the sidebar which conversation is on screen', () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [{ role: 'user', content: 'Why did the payout fail?' }],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
      activeConversations: [],
      completedRuns: 0,
      sessionId: 'a3bb189e-8bf9-4888-9912-ace4e6543002',
    })

    render(<Chat />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('selected-conversation').textContent).toBe('a3bb189e-8bf9-4888-9912-ace4e6543002')
  })

  it('refreshes the conversation list every time a run finishes', () => {
    useAuth.mockReturnValue({
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    })
    useChat.mockReturnValue({
      messages: [],
      isLoading: false,
      sendMessage: vi.fn(),
      stopGeneration: vi.fn(),
      newChat: vi.fn(),
      activeConversations: [],
      completedRuns: 3,
      sessionId: null,
    })

    render(<Chat />, { wrapper: MemoryRouter })

    expect(screen.getByTestId('conversations-reload-key').textContent).toBe('3')
  })

  describe('bots', () => {
    const SIGNED_IN = {
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    }
    const TRIAGER = {
      id: 3,
      name: 'Ticket triager',
      description: 'Reviews the new tickets.',
      profile: 'tech',
      avatarSeed: 'seed-3',
      unreadCount: 0,
    }
    const RELEASES = {
      id: 4,
      name: 'Release notes',
      description: 'Writes the release notes.',
      profile: 'support',
      avatarSeed: 'seed-4',
      unreadCount: 0,
    }

    function respond(body, status = 200) {
      return { ok: status < 400, status, json: async () => body }
    }

    function chatState(overrides = {}) {
      return {
        messages: [],
        isLoading: false,
        sendMessage: vi.fn(),
        stopGeneration: vi.fn(),
        newChat: vi.fn(),
        loadConversation: vi.fn().mockResolvedValue(),
        openBot: vi.fn().mockResolvedValue(),
        refreshBot: vi.fn().mockResolvedValue(),
        activeConversations: [],
        busyBotIds: [],
        completedRuns: 0,
        sessionId: 'a3bb189e-8bf9-4888-9912-ace4e6543002',
        ...overrides,
      }
    }

    function serveBots(initialBots) {
      let bots = initialBots
      global.fetch = vi.fn().mockImplementation((url, options) => {
        const path = String(url)
        if (path === '/api/bots' && options.method === 'POST') {
          const created = { ...TRIAGER, ...JSON.parse(options.body), id: 8 }
          bots = [...bots, created]
          return Promise.resolve(respond({ bot: created }, 201))
        }
        if (path.startsWith('/api/bots/') && options.method === 'DELETE') {
          bots = []
          return Promise.resolve(respond({ ok: true }))
        }
        if (path === '/api/bots') return Promise.resolve(respond({ bots }))
        if (path.endsWith('/routines')) return Promise.resolve(respond({ routines: [] }))
        if (path.endsWith('/memories')) return Promise.resolve(respond({ memories: [] }))
        if (path.endsWith('/skills')) return Promise.resolve(respond({ skills: [] }))
        if (path.includes('/skills/')) {
          return Promise.resolve(
            respond({
              skill: { id: 2, name: 'disputes-summary', whenToUse: 'Weekly.', instructions: 'Answer with a table.' },
            })
          )
        }
        return Promise.resolve(respond({ ok: true }))
      })
    }

    function LocationProbe() {
      return <span data-testid="location">{useLocation().pathname}</span>
    }

    function NavigationTypeProbe() {
      return <span data-testid="navigation-type">{useNavigationType()}</span>
    }

    it('lists the bots and asks to pick one at /bots', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())

      render(
        <MemoryRouter initialEntries={['/bots']}>
          <Chat />
        </MemoryRouter>
      )

      expect(await screen.findByRole('link', { name: /ticket triager/i })).toHaveAttribute('href', '/bots/3')
      expect(screen.getByRole('heading', { name: 'Pick a bot' })).toBeInTheDocument()
      expect(screen.queryByTestId('chat')).not.toBeInTheDocument()
    })

    it('opens the chat of the bot at /bots/:botId and marks it read', async () => {
      serveBots([TRIAGER])
      const state = chatState()
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(state)

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
        </MemoryRouter>
      )

      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      expect(screen.getByRole('link', { name: /ticket triager/i })).toHaveAttribute('aria-current', 'page')
      expect(useChat.mock.lastCall[3]).toBe(3)
      expect(state.openBot).toHaveBeenCalledWith(3)
      await waitFor(() =>
        expect(
          global.fetch.mock.calls.some(([url, options]) => url === '/api/bots/3/read' && options.method === 'POST')
        ).toBe(true)
      )
      expect(screen.getByTestId('selected-conversation')).toBeEmptyDOMElement()
    })

    it('says the bot was not found when it is not one of the bots of the user', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())

      render(
        <MemoryRouter initialEntries={['/bots/99']}>
          <Chat />
        </MemoryRouter>
      )

      expect(await screen.findByRole('heading', { name: 'Bot not found.' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /ticket triager/i })).not.toHaveAttribute('aria-current')
      expect(screen.queryByTestId('chat')).not.toBeInTheDocument()
    })

    it('sends the messages of a bot with every tool and the profile of the bot', async () => {
      serveBots([TRIAGER])
      const state = chatState()
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(state)
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
        </MemoryRouter>
      )
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      await user.click(screen.getByText('Send'))

      expect(state.sendMessage).toHaveBeenCalledTimes(1)
      expect(state.sendMessage).toHaveBeenCalledWith('hello', {
        selectedSources: ['yolo'],
        profile: 'tech',
        skills: [],
        attachments: [],
        mentions: [],
      })
    })

    it('hands the bots to the chat and sends the ones the user mentioned', async () => {
      serveBots([TRIAGER, RELEASES])
      const state = chatState()
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(state)
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
        </MemoryRouter>
      )
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      expect(screen.getByTestId('chat-bots')).toHaveTextContent('Ticket triager,Release notes')
      await user.click(screen.getByText('Send Mention'))

      expect(state.sendMessage).toHaveBeenCalledTimes(1)
      expect(state.sendMessage).toHaveBeenCalledWith('ask @Release notes', {
        selectedSources: ['yolo'],
        profile: 'tech',
        skills: [],
        attachments: [],
        mentions: [{ botId: 4, name: 'Release notes' }],
      })
    })

    it('switches to another bot from the list while the chat stays beside it', async () => {
      serveBots([TRIAGER, RELEASES])
      const state = chatState()
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(state)
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      await user.click(screen.getByRole('link', { name: /release notes/i }))

      expect(screen.getByTestId('location')).toHaveTextContent('/bots/4')
      expect(screen.getByTestId('chat-bot')).toHaveTextContent('Release notes')
      expect(screen.getByRole('link', { name: /release notes/i })).toHaveAttribute('aria-current', 'page')
      expect(screen.getByRole('link', { name: /ticket triager/i })).toBeInTheDocument()
      expect(useChat.mock.lastCall[3]).toBe(4)
      expect(state.openBot).toHaveBeenLastCalledWith(4)
    })

    it('shows in the list which bots are still answering', async () => {
      serveBots([TRIAGER, RELEASES])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState({ busyBotIds: [3] }))

      render(
        <MemoryRouter initialEntries={['/bots/4']}>
          <Chat />
        </MemoryRouter>
      )

      expect(await screen.findByRole('link', { name: /ticket triager/i })).toHaveTextContent('Thinking…')
      expect(screen.getByRole('link', { name: /release notes/i })).not.toHaveTextContent('Thinking…')
    })

    it('offers no sources to pick in the chat of a bot', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
        </MemoryRouter>
      )

      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      expect(screen.queryByText('Open Sources')).not.toBeInTheDocument()
    })

    it('goes back to the list from the chat of a bot', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      await user.click(screen.getByText('Back To Bots'))

      expect(screen.getByTestId('location')).toHaveTextContent(/^\/bots$/)
      expect(screen.getByRole('heading', { name: 'Pick a bot' })).toBeInTheDocument()
      expect(screen.queryByTestId('chat')).not.toBeInTheDocument()
    })

    it('marks the bots link while a bot has something new', async () => {
      serveBots([{ ...TRIAGER, unreadCount: 2 }])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())

      render(<Chat />, { wrapper: MemoryRouter })

      await waitFor(() => expect(screen.getByTestId('has-unread-bots')).toHaveTextContent('true'))
    })

    it('goes back to the chat when a new chat starts from a bot', async () => {
      serveBots([TRIAGER])
      const state = chatState()
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(state)
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      await user.click(screen.getByText('New Chat'))

      expect(state.newChat).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('location')).toHaveTextContent('/chat')
    })

    it('goes back to the chat to open a conversation from a bot', async () => {
      serveBots([TRIAGER])
      const state = chatState()
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(state)
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )
      await user.click(screen.getByText('Load Conversation'))

      expect(state.loadConversation).toHaveBeenCalledWith('conv-1')
      expect(screen.getByTestId('location')).toHaveTextContent('/chat')
    })

    it('creates a bot and opens its chat', async () => {
      serveBots([])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots']}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )
      await user.click(await screen.findByRole('button', { name: 'Create a bot' }))
      await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Release notes')
      await user.type(screen.getByRole('textbox', { name: 'What is it for?' }), 'Writes the release notes.')
      await user.click(screen.getByRole('button', { name: 'Create bot' }))

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/bots/8'))
      expect(screen.getByTestId('chat-bot')).toHaveTextContent('Release notes')
      expect(screen.queryByRole('dialog', { name: 'New bot' })).not.toBeInTheDocument()
    })

    it('opens the routines of the bot on a page with a way back to its chat', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      await user.click(screen.getByText('Open Routines'))

      expect(screen.getByTestId('location')).toHaveTextContent('/bots/3/routines')
      expect(await screen.findByRole('heading', { name: 'Routines' })).toBeInTheDocument()
      expect(screen.queryByTestId('chat')).not.toBeInTheDocument()
      expect(screen.queryByTestId('chat-bot')).not.toBeInTheDocument()

      await user.click(screen.getByRole('link', { name: 'Back to Ticket triager' }))

      expect(screen.getByTestId('location')).toHaveTextContent(/^\/bots\/3$/)
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
    })

    it('does not mark the bot as read while its routines are on screen', async () => {
      serveBots([{ ...TRIAGER, unreadCount: 2 }])
      const state = chatState()
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(state)

      render(
        <MemoryRouter initialEntries={['/bots/3/routines']}>
          <Chat />
        </MemoryRouter>
      )

      expect(await screen.findByRole('heading', { name: 'Routines' })).toBeInTheDocument()
      expect(global.fetch.mock.calls.some(([url]) => String(url) === '/api/bots/3/read')).toBe(false)
      expect(state.openBot).not.toHaveBeenCalled()
    })

    it('opens the memory page of the bot and goes back to its chat', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      await user.click(screen.getByText('Open Memory'))

      expect(screen.getByTestId('location')).toHaveTextContent('/bots/3/memory')
      expect(screen.getByRole('heading', { name: 'Memory' })).toBeInTheDocument()
      expect(await screen.findByText(/Nothing saved yet/)).toBeInTheDocument()
      expect(screen.queryByTestId('chat')).not.toBeInTheDocument()

      await user.click(screen.getByRole('link', { name: 'Back to Ticket triager' }))

      expect(screen.getByTestId('location')).toHaveTextContent('/bots/3')
      expect(screen.getByTestId('chat')).toBeInTheDocument()
    })

    it('opens the memory page straight from its address', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())

      render(
        <MemoryRouter initialEntries={['/bots/3/memory']}>
          <Chat />
        </MemoryRouter>
      )

      expect(await screen.findByRole('heading', { name: 'Memory' })).toBeInTheDocument()
      expect(await screen.findByText(/Nothing saved yet/)).toBeInTheDocument()
    })

    it('keeps the unread reports of a bot unread when its memory page is opened straight from its address', async () => {
      serveBots([{ ...TRIAGER, unreadCount: 2 }])
      const state = chatState()
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(state)

      render(
        <MemoryRouter initialEntries={['/bots/3/memory']}>
          <Chat />
        </MemoryRouter>
      )

      expect(await screen.findByRole('heading', { name: 'Memory' })).toBeInTheDocument()
      await waitFor(() => expect(screen.getByTestId('has-unread-bots')).toHaveTextContent('true'))
      expect(state.openBot).not.toHaveBeenCalled()
      expect(
        global.fetch.mock.calls.some(([url, options]) => url === '/api/bots/3/read' && options.method === 'POST')
      ).toBe(false)
    })

    it('says the bot is not found on the memory page of a bot that does not exist', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())

      render(
        <MemoryRouter initialEntries={['/bots/99/memory']}>
          <Chat />
        </MemoryRouter>
      )

      expect(await screen.findByText('Bot not found.')).toBeInTheDocument()
    })

    it('opens the skills page of the bot without the chat under it, and goes back to its chat', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      await user.click(screen.getByText('Open Skills'))

      expect(screen.getByTestId('location')).toHaveTextContent('/bots/3/skills')
      expect(screen.getByRole('heading', { name: 'Skills' })).toBeInTheDocument()
      expect(await screen.findByText(/^No skills yet\./)).toBeInTheDocument()
      expect(screen.queryByTestId('chat')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: /ticket triager/i, current: 'page' })).toBeInTheDocument()
      expect(useChat.mock.lastCall[3]).toBe(3)

      await user.click(screen.getByRole('link', { name: 'Back to Ticket triager' }))

      expect(screen.getByTestId('location')).toHaveTextContent('/bots/3')
      expect(screen.getByTestId('chat')).toBeInTheDocument()
    })

    it('opens a skill of the bot straight from its address and goes back to the skills on cancel', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3/skills', '/bots/3/skills/disputes-summary']} initialIndex={1}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )

      expect(await screen.findByRole('textbox', { name: 'Instructions' })).toHaveValue('Answer with a table.')
      expect(screen.getByRole('heading', { level: 1, name: 'disputes-summary' })).toBeInTheDocument()
      expect(screen.queryByTestId('chat')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Cancel' }))

      expect(screen.getByTestId('location')).toHaveTextContent('/bots/3/skills')
      expect(await screen.findByRole('heading', { level: 1, name: 'Skills' })).toBeInTheDocument()
    })

    it('goes back to the skills after saving one opened from them, and shows them as they are now', async () => {
      const skill = { id: 2, name: 'disputes-summary', whenToUse: 'Weekly.', instructions: 'Answer with a table.' }
      let skills = [skill]
      global.fetch = vi.fn().mockImplementation((url, options) => {
        const path = String(url)
        if (path === '/api/bots') return Promise.resolve(respond({ bots: [TRIAGER] }))
        if (path === '/api/bots/3/skills') return Promise.resolve(respond({ skills }))
        if (options.method === 'PUT') {
          skills = [{ ...skill, ...JSON.parse(options.body) }]
          return Promise.resolve(respond({ skill: skills[0] }))
        }
        if (path === '/api/bots/3/skills/disputes-summary') return Promise.resolve(respond({ skill }))
        return Promise.resolve(respond({ ok: true }))
      })
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3/skills']}>
          <Chat />
          <LocationProbe />
          <NavigationTypeProbe />
        </MemoryRouter>
      )
      await user.click(await screen.findByRole('link', { name: 'disputes-summary' }))
      const name = await screen.findByRole('textbox', { name: 'Name' })
      await user.clear(name)
      await user.type(name, 'disputes-report')
      await user.click(screen.getByRole('button', { name: 'Save changes' }))

      expect(await screen.findByRole('link', { name: 'disputes-report' })).toBeInTheDocument()
      expect(screen.getByTestId('location')).toHaveTextContent('/bots/3/skills')
      expect(screen.getByTestId('navigation-type')).toHaveTextContent('POP')
      expect(screen.queryByRole('link', { name: 'disputes-summary' })).not.toBeInTheDocument()
      const listCalls = global.fetch.mock.calls.filter(([url]) => url === '/api/bots/3/skills')
      expect(listCalls).toHaveLength(2)
    })

    it('says the bot is not found on the skills page of a bot that does not exist', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())

      render(
        <MemoryRouter initialEntries={['/bots/99/skills']}>
          <Chat />
        </MemoryRouter>
      )

      expect(await screen.findByText('Bot not found.')).toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Skills' })).not.toBeInTheDocument()
      expect(global.fetch.mock.calls.some(([url]) => String(url).endsWith('/skills'))).toBe(false)
    })

    it('edits the bot from its chat', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
        </MemoryRouter>
      )
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      await user.click(screen.getByText('Edit Bot'))

      expect(screen.getByRole('dialog', { name: 'Edit bot' })).toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Ticket triager')

      await user.click(screen.getByRole('button', { name: 'Save' }))

      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit bot' })).not.toBeInTheDocument())
      expect(global.fetch.mock.calls.some(([url, options]) => url === '/api/bots/3' && options.method === 'PUT')).toBe(
        true
      )
    })

    it('returns to the bots once the bot is deleted', async () => {
      serveBots([TRIAGER])
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/bots/3']}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )
      expect(await screen.findByTestId('chat-bot')).toHaveTextContent('Ticket triager')
      await user.click(screen.getByText('Edit Bot'))
      await user.click(screen.getByRole('button', { name: 'Delete bot' }))
      await user.click(screen.getByRole('button', { name: 'Yes, delete' }))

      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/bots$/))
      expect(await screen.findByRole('heading', { name: 'Your own assistants' })).toBeInTheDocument()
      expect(screen.queryByRole('dialog', { name: 'Edit bot' })).not.toBeInTheDocument()
    })

    it('badges the app icon with the messages the bots left unread', async () => {
      serveBots([
        { ...TRIAGER, unreadCount: 2 },
        { ...RELEASES, unreadCount: 3 },
      ])
      const setAppBadge = vi.fn().mockResolvedValue()
      Object.defineProperty(navigator, 'setAppBadge', { value: setAppBadge, configurable: true })
      Object.defineProperty(navigator, 'clearAppBadge', { value: vi.fn().mockResolvedValue(), configurable: true })
      onTestFinished(() => {
        delete navigator.setAppBadge
        delete navigator.clearAppBadge
      })
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())

      render(<Chat />, { wrapper: MemoryRouter })

      await waitFor(() => expect(setAppBadge).toHaveBeenCalledWith(5))
    })
  })

  describe('links', () => {
    const CONVERSATION_ID = '0b6f5c1e-8f4a-4d2b-9c3e-2a1b0c9d8e7f'
    const SIGNED_IN = {
      token: 'tok',
      isAuthenticated: true,
      loginWithGoogle: vi.fn(),
      logout: vi.fn(),
      error: null,
      isLoggingIn: false,
    }

    function chatState() {
      return {
        messages: [],
        isLoading: false,
        sendMessage: vi.fn(),
        stopGeneration: vi.fn(),
        newChat: vi.fn(),
        loadConversation: vi.fn().mockResolvedValue(),
        activeConversations: [],
        busyBotIds: [],
        completedRuns: 0,
        sessionId: null,
      }
    }

    function LocationProbe() {
      const location = useLocation()
      return <span data-testid="location">{`${location.pathname}${location.search}`}</span>
    }

    beforeEach(() => {
      global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ bots: [] }) })
    })

    it('opens the conversation a notification links to and drops the link', async () => {
      const state = chatState()
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(state)

      render(
        <MemoryRouter initialEntries={[`/chat?conversation=${CONVERSATION_ID}`]}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )

      expect(state.loadConversation).toHaveBeenCalledTimes(1)
      expect(state.loadConversation).toHaveBeenCalledWith(CONVERSATION_ID)
      await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/chat$/))
    })

    it('keeps a linked conversation until the user signs in', () => {
      const state = chatState()
      useAuth.mockReturnValue({ ...SIGNED_IN, token: null, isAuthenticated: false })
      useChat.mockReturnValue(state)

      render(
        <MemoryRouter initialEntries={[`/chat?conversation=${CONVERSATION_ID}`]}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )

      expect(screen.getByTestId('login')).toBeInTheDocument()
      expect(state.loadConversation).not.toHaveBeenCalled()
      expect(screen.getByTestId('location')).toHaveTextContent(`/chat?conversation=${CONVERSATION_ID}`)
    })

    it('hands a share to the chat panel and drops the link once it was read', async () => {
      useAuth.mockReturnValue(SIGNED_IN)
      useChat.mockReturnValue(chatState())
      const user = userEvent.setup()

      render(
        <MemoryRouter initialEntries={['/chat?shared=1']}>
          <Chat />
          <LocationProbe />
        </MemoryRouter>
      )
      expect(screen.getByTestId('chat-shared')).toHaveTextContent('true')

      await user.click(screen.getByText('Shared Content Read'))

      expect(screen.getByTestId('chat-shared')).toHaveTextContent('false')
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/chat$/)
    })
  })

  describe('voice mode', () => {
    function signIn(sendMessage = vi.fn()) {
      useAuth.mockReturnValue({
        token: 'tok',
        isAuthenticated: true,
        loginWithGoogle: vi.fn(),
        logout: vi.fn(),
        error: null,
        isLoggingIn: false,
      })
      useChat.mockReturnValue({
        messages: [],
        isLoading: false,
        sendMessage,
        stopGeneration: vi.fn(),
        newChat: vi.fn(),
      })
    }

    function mockVoiceConfig(voice) {
      global.fetch = vi.fn(url =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: async () => (String(url).endsWith('/api/voice') ? { voice } : {}),
        })
      )
    }

    it('offers voice mode only when it is available', async () => {
      signIn()
      mockVoiceConfig({ available: false, avatarVersion: null })

      render(<Chat />, { wrapper: MemoryRouter })

      await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/voice', expect.anything()))
      expect(screen.queryByRole('button', { name: 'Start Voice' })).not.toBeInTheDocument()
    })

    it('opens voice mode with the avatar and starts listening in the same click', async () => {
      signIn()
      mockVoiceConfig({ available: true, avatarVersion: 'abc123' })

      render(<Chat />, { wrapper: MemoryRouter })
      await userEvent.click(await screen.findByRole('button', { name: 'Start Voice' }))

      expect(voiceSession.start).toHaveBeenCalledTimes(1)
      expect(voiceSession.start).toHaveBeenCalledWith()
      expect(screen.getByTestId('voice-mode')).toHaveAttribute('data-avatar', 'abc123')
      expect(screen.getByTestId('voice-mode')).toHaveAttribute('data-messages', '0')
      expect(screen.getByTestId('voice-mode')).toHaveAttribute('data-loading', 'false')

      await userEvent.click(screen.getByRole('button', { name: 'End Voice' }))

      expect(voiceSession.end).toHaveBeenCalledTimes(1)
      expect(voiceSession.end).toHaveBeenCalledWith()
      expect(screen.queryByTestId('voice-mode')).not.toBeInTheDocument()
    })

    it('ends the call and opens an artifact picked from the transcript', async () => {
      signIn()
      mockVoiceConfig({ available: true, avatarVersion: null })

      render(<Chat />, { wrapper: MemoryRouter })
      await userEvent.click(await screen.findByRole('button', { name: 'Start Voice' }))
      await userEvent.click(screen.getByRole('button', { name: 'Open Voice Artifact' }))

      expect(voiceSession.end).toHaveBeenCalledTimes(1)
      expect(screen.queryByTestId('voice-mode')).not.toBeInTheDocument()
      await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('/api/artifacts/art-1', expect.anything()))
    })

    it('does not reopen voice mode after the session expired and the person signed in again', async () => {
      signIn()
      mockVoiceConfig({ available: true, avatarVersion: null })

      const { rerender } = render(<Chat />, { wrapper: MemoryRouter })
      await userEvent.click(await screen.findByRole('button', { name: 'Start Voice' }))
      expect(screen.getByTestId('voice-mode')).toBeInTheDocument()

      useAuth.mockReturnValue({
        token: null,
        isAuthenticated: false,
        loginWithGoogle: vi.fn(),
        logout: vi.fn(),
        error: null,
        isLoggingIn: false,
      })
      rerender(<Chat />)
      expect(screen.getByTestId('login')).toBeInTheDocument()

      signIn()
      rerender(<Chat />)

      expect(screen.queryByTestId('voice-mode')).not.toBeInTheDocument()
    })

    it('sends what was said as a voice message with the selected sources and profile', () => {
      const sendMessage = vi.fn()
      signIn(sendMessage)
      mockVoiceConfig({ available: true, avatarVersion: null })

      render(<Chat />, { wrapper: MemoryRouter })
      const { onSend } = useVoiceConversation.mock.calls.at(-1)[0]
      onSend('is checkout down?')

      expect(sendMessage).toHaveBeenCalledTimes(1)
      expect(sendMessage).toHaveBeenCalledWith('is checkout down?', {
        selectedSources: ['yolo'],
        profile: expect.any(String),
        voice: true,
      })
    })
  })
})

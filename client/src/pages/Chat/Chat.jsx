import { useEffect, useState } from 'react'
import { useChat } from './hooks/useChat/useChat.js'
import { useArtifacts } from './hooks/useArtifacts/useArtifacts.js'
import { useBots } from './hooks/useBots/useBots.js'
import { useChatView } from './hooks/useChatView/useChatView.js'
import { useOpenBot } from './hooks/useOpenBot/useOpenBot.js'
import { useScheduleDrafts } from './hooks/useScheduleDrafts/useScheduleDrafts.js'
import { useConversationLink } from './hooks/useConversationLink/useConversationLink.js'
import { useLinkParam } from './hooks/useLinkParam/useLinkParam.js'
import { useAppBadge } from './hooks/useAppBadge/useAppBadge.js'
import { useVoiceConversation } from './hooks/useVoiceConversation/useVoiceConversation.js'
import { useArtifactShare } from '../../hooks/useArtifactShare/useArtifactShare.js'
import { useAuth } from '../../hooks/useAuth/useAuth.js'
import { useAuthMethods } from '../../hooks/useAuthMethods/useAuthMethods.js'
import { useAuthedResource } from '../../hooks/useAuthedResource/useAuthedResource.js'
import { usePushNotifications } from './hooks/usePushNotifications/usePushNotifications.js'
import { useSkills } from '../../hooks/useSkills/useSkills.js'
import { useRepos } from '../../hooks/useRepos/useRepos.js'
import Sidebar from './Sidebar/Sidebar.jsx'
import ChatPanel from './ChatPanel/ChatPanel.jsx'
import ArtifactPanel from './ArtifactPanel/ArtifactPanel.jsx'
import Login from '../../common/Login/Login.jsx'
import ScreenTransition from '../../common/ScreenTransition/ScreenTransition.jsx'
import ShareModal from '../../common/ShareModal/ShareModal.jsx'
import SettingsModal from './SettingsModal/SettingsModal.jsx'
import SchedulesView from './SchedulesView/SchedulesView.jsx'
import ArtifactsModal from './ArtifactsModal/ArtifactsModal.jsx'
import BotsPanel from './BotsPanel/BotsPanel.jsx'
import BotsIntro from './BotsIntro/BotsIntro.jsx'
import BotNotFound from './BotNotFound/BotNotFound.jsx'
import BotFormModal from './BotFormModal/BotFormModal.jsx'
import BotMemory from './BotMemory/BotMemory.jsx'
import BotSkills from './BotSkills/BotSkills.jsx'
import BotSkillEditor from './BotSkillEditor/BotSkillEditor.jsx'
import RoutinesView from './RoutinesView/RoutinesView.jsx'
import SourcesSheet from './SourcesSheet/SourcesSheet.jsx'
import VoiceMode from './VoiceMode/VoiceMode.jsx'
import { summarizeSources } from './source-summary.js'
import { toggleSourceSelection } from './source-selection.js'
import { DEFAULT_PROFILE, SHARED_PARAM, YOLO_SOURCE } from '../../constants.js'
import {
  absoluteAppUrl,
  createShare,
  getIntegrations,
  getVoiceConfig,
  getWrappedAvailability,
} from '../../services/services.js'
import './Chat.css'

const SIDEBAR_COLLAPSED_KEY = 'sidebarCollapsed'
const BOT_FORM_CREATE = 'create'
const BOT_FORM_EDIT = 'edit'
const BOT_SOURCES = [YOLO_SOURCE]

function hasUnread(bot) {
  return bot.unreadCount > 0
}

function unreadTotal(bots) {
  return bots.reduce((total, bot) => total + bot.unreadCount, 0)
}

export default function Chat({ initialQuestion = '' }) {
  const [selectedSources, setSelectedSources] = useState([YOLO_SOURCE])
  const [selectedProfile, setSelectedProfile] = useState(
    () => localStorage.getItem('selectedProfile') || DEFAULT_PROFILE
  )
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(
    () => localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true'
  )
  const [conversationShareUrl, setConversationShareUrl] = useState(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [artifactsOpen, setArtifactsOpen] = useState(false)
  const [botForm, setBotForm] = useState(null)
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const [isVoiceOpen, setIsVoiceOpen] = useState(false)
  const {
    token,
    user,
    isAuthenticated,
    impersonator,
    loginWithGoogle,
    loginWithPassword,
    loginWithPasskey,
    logout,
    error: authError,
    isLoggingIn,
  } = useAuth()
  const authMethods = useAuthMethods(!isAuthenticated)
  const view = useChatView()
  const scheduleDrafts = useScheduleDrafts()
  const routineDrafts = useScheduleDrafts()
  const bots = useBots(token, logout)
  const bot = bots.bots.find(candidate => candidate.id === view.botId) ?? null
  const skills = useSkills(token, logout)
  const repos = useRepos(token, logout)
  const [integrationsReloadKey, setIntegrationsReloadKey] = useState(0)
  const integrations = useAuthedResource(getIntegrations, {
    key: 'integrations',
    token,
    initialValue: [],
    reloadKey: integrationsReloadKey,
  })
  const wrappedYear = useAuthedResource(getWrappedAvailability, { key: 'year', token, initialValue: null })
  const voiceConfig = useAuthedResource(getVoiceConfig, { key: 'voice', token, initialValue: null })
  const artifacts = useArtifacts(token, logout)
  const artifactShare = useArtifactShare(token, logout)
  const {
    messages,
    isLoading,
    isFetching,
    fetchError,
    conversationKey,
    activeConversations,
    busyBotIds,
    completedRuns,
    sendMessage,
    stopGeneration,
    newChat,
    loadConversation,
    openBot,
    refreshBot,
    sessionId,
  } = useChat(token, logout, artifacts.openPublished, view.chatBotId)
  useOpenBot({
    token,
    botId: view.openBotId,
    unreadCount: bot?.unreadCount ?? 0,
    isLoading,
    openBot,
    refreshBot,
    reloadBots: bots.reload,
    onLogout: logout,
  })
  const voice = useVoiceConversation({
    token,
    onLogout: logout,
    messages,
    isLoading,
    onSend: handleVoiceSend,
    onStop: stopGeneration,
  })
  useConversationLink(token, loadConversation)
  useAppBadge(unreadTotal(bots.bots))
  const sharedLink = useLinkParam(SHARED_PARAM)
  const push = usePushNotifications(token, logout)

  useEffect(() => {
    if (!token) setIsVoiceOpen(false)
  }, [token])

  if (!isAuthenticated) {
    return (
      <Login
        onLogin={authMethods?.google ? loginWithGoogle : undefined}
        onPasskeyLogin={authMethods?.passkey && loginWithPasskey}
        onPasswordLogin={authMethods?.password ? loginWithPassword : undefined}
        error={authError}
        isLoading={isLoggingIn || authMethods === null}
      />
    )
  }

  function toggleSource(sourceId) {
    setSelectedSources(prev => toggleSourceSelection(prev, sourceId))
  }

  function handleProfileChange(profile) {
    setSelectedProfile(profile)
    localStorage.setItem('selectedProfile', profile)
  }

  function handleSidebarCollapsed(collapsed) {
    setIsSidebarCollapsed(collapsed)
    localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed))
  }

  function sendContext() {
    if (bot) return { selectedSources: BOT_SOURCES, profile: bot.profile }

    return { selectedSources, profile: selectedProfile }
  }

  function handleSend(text, { skills = [], attachments = [], mentions = [] } = {}) {
    sendMessage(text, { ...sendContext(), skills, attachments, mentions })
  }

  function handleVoiceSend(text) {
    sendMessage(text, { ...sendContext(), voice: true })
  }

  function handleOpenVoice() {
    setIsVoiceOpen(true)
    voice.start()
  }

  function handleCloseVoice() {
    voice.end()
    setIsVoiceOpen(false)
  }

  function handleOpenArtifactFromVoice(artifactId) {
    handleCloseVoice()
    artifacts.openArtifact(artifactId)
  }

  function handleNewChat() {
    newChat()
    view.showChat()
    setSidebarOpen(false)
  }

  function handleOpenFromSidebar(open) {
    setSidebarOpen(false)
    open(true)
  }

  async function handleLoadConversation(id) {
    view.showChat()
    await loadConversation(id)
    setSidebarOpen(false)
  }

  async function handleBotCreated(created) {
    await bots.reload()
    setBotForm(null)
    view.showBot(created.id)
  }

  async function handleBotUpdated() {
    await bots.reload()
    setBotForm(null)
  }

  async function handleBotDeleted() {
    setBotForm(null)
    view.showBots()
    await bots.reload()
  }

  function handleArtifactDeleted(artifactId) {
    if (artifactId === artifacts.openId) artifacts.close()
  }

  async function handleShare() {
    if (!sessionId) return
    try {
      const data = await createShare(token, sessionId)
      setConversationShareUrl(absoluteAppUrl(data.url))
    } catch (err) {
      console.error('Share failed:', err) // eslint-disable-line no-console
    }
  }

  return (
    <div className="chat-page">
      <div
        className={`chat-page__overlay ${sidebarOpen ? 'chat-page__overlay--visible' : ''}`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />
      <Sidebar
        selectedSources={selectedSources}
        onToggleSource={toggleSource}
        selectedProfile={selectedProfile}
        onSelectProfile={handleProfileChange}
        onNewChat={handleNewChat}
        onLogout={logout}
        onOpenArtifacts={() => handleOpenFromSidebar(setArtifactsOpen)}
        onOpenSettings={() => handleOpenFromSidebar(setSettingsOpen)}
        onLoadConversation={handleLoadConversation}
        conversationsReloadKey={completedRuns}
        activeConversations={activeConversations}
        selectedConversationId={view.isChatView ? sessionId : null}
        hasUnreadBots={bots.bots.some(hasUnread)}
        wrappedYear={wrappedYear}
        integrations={integrations}
        repos={repos}
        token={token}
        user={user}
        isOpen={sidebarOpen}
        isCollapsed={isSidebarCollapsed}
        onOpen={() => setSidebarOpen(true)}
        onClose={() => setSidebarOpen(false)}
        onCollapse={() => handleSidebarCollapsed(true)}
      />
      {view.isSchedulesView && (
        <SchedulesView
          token={token}
          onLogout={logout}
          view={view}
          drafts={scheduleDrafts}
          integrations={integrations}
          repos={repos}
          defaultProfile={selectedProfile}
          isSidebarCollapsed={isSidebarCollapsed}
          onOpenSidebar={() => setSidebarOpen(true)}
          onExpandSidebar={() => handleSidebarCollapsed(false)}
          onOpenConversation={handleLoadConversation}
        />
      )}
      {view.isRoutinesView && (
        <RoutinesView
          token={token}
          onLogout={logout}
          view={view}
          bot={bot}
          bots={bots.bots}
          isBotLoading={bots.loading}
          drafts={routineDrafts}
          isSidebarCollapsed={isSidebarCollapsed}
          onOpenSidebar={() => setSidebarOpen(true)}
          onExpandSidebar={() => handleSidebarCollapsed(false)}
        />
      )}
      {(view.isBotsView || view.isBotPageView) && (
        <ScreenTransition>
          <BotsPanel
            bots={bots.bots}
            busyBotIds={busyBotIds}
            loading={bots.loading}
            error={bots.error}
            isBotOpen={view.isBotPageView}
            onCreate={() => setBotForm(BOT_FORM_CREATE)}
            isSidebarCollapsed={isSidebarCollapsed}
            onOpenSidebar={() => setSidebarOpen(true)}
            onExpandSidebar={() => handleSidebarCollapsed(false)}
          />
        </ScreenTransition>
      )}
      {view.isBotsView && (
        <ScreenTransition>
          <BotsIntro
            bots={bots.bots}
            loading={bots.loading}
            error={bots.error}
            onCreate={() => setBotForm(BOT_FORM_CREATE)}
          />
        </ScreenTransition>
      )}
      {view.isMemoryView && bot && (
        <ScreenTransition>
          <BotMemory bot={bot} token={token} onLogout={logout} />
        </ScreenTransition>
      )}
      {view.isSkillsView && bot && !view.skillName && (
        <ScreenTransition>
          <BotSkills bot={bot} token={token} onLogout={logout} />
        </ScreenTransition>
      )}
      {view.skillName && bot && (
        <ScreenTransition>
          <BotSkillEditor
            key={view.skillName}
            bot={bot}
            skillName={view.skillName}
            token={token}
            onLogout={logout}
            onClose={() => view.showBotSkills(bot.id, { replace: true })}
          />
        </ScreenTransition>
      )}
      {view.isBotPageView && !bot && (
        <ScreenTransition>
          <BotNotFound loading={bots.loading} />
        </ScreenTransition>
      )}
      {(view.isChatView || (view.isBotView && bot)) && (
        <ScreenTransition animatesUpdates>
          <ChatPanel
            messages={messages}
            isLoading={isLoading}
            conversationKey={conversationKey}
            onSend={handleSend}
            onStop={stopGeneration}
            hasSourcesSelected={Boolean(bot) || selectedSources.length > 0}
            onOpenSidebar={() => setSidebarOpen(true)}
            isSidebarCollapsed={isSidebarCollapsed}
            onExpandSidebar={() => handleSidebarCollapsed(false)}
            onShare={handleShare}
            onLogout={logout}
            integrations={integrations}
            wrappedYear={wrappedYear}
            token={token}
            skills={skills.skills}
            bots={bots.bots}
            initialQuestion={initialQuestion}
            onOpenArtifact={artifacts.openArtifact}
            bot={bot}
            isFetching={isFetching}
            fetchError={fetchError}
            onOpenMemory={() => view.showBotMemory(bot.id)}
            onOpenSkills={() => view.showBotSkills(bot.id)}
            onOpenRoutines={() => view.showRoutines(bot.id)}
            onEditBot={() => setBotForm(BOT_FORM_EDIT)}
            onBackToBots={view.showBots}
            isShared={sharedLink.value !== null}
            onSharedContentRead={sharedLink.clear}
            onNewChat={handleNewChat}
            sourcesLabel={summarizeSources({ selectedSources, integrations, profile: selectedProfile })}
            onOpenSources={bot ? null : () => setSourcesOpen(true)}
            onStartVoice={voiceConfig?.available ? handleOpenVoice : null}
          />
        </ScreenTransition>
      )}
      {isVoiceOpen && (
        <VoiceMode
          voice={voice}
          messages={messages}
          isLoading={isLoading}
          avatarVersion={voiceConfig?.avatarVersion ?? null}
          title={bot?.name ?? null}
          token={token}
          onLogout={logout}
          onOpenArtifact={handleOpenArtifactFromVoice}
          onClose={handleCloseVoice}
        />
      )}
      {artifacts.openId && (
        <ArtifactPanel
          artifactId={artifacts.openId}
          artifact={artifacts.artifact}
          html={artifacts.html}
          version={artifacts.version}
          loading={artifacts.loading}
          error={artifacts.error}
          onSelectVersion={artifacts.selectVersion}
          onShare={() => artifactShare.share(artifacts.openId, artifacts.version)}
          shareError={artifactShare.error}
          onDeleteVersion={artifacts.removeVersion}
          deleteError={artifacts.deleteError}
          onClose={artifacts.close}
        />
      )}
      {conversationShareUrl && (
        <ShareModal
          url={conversationShareUrl}
          title="Share conversation"
          onClose={() => setConversationShareUrl(null)}
        />
      )}
      {artifactShare.shareUrl && (
        <ShareModal url={artifactShare.shareUrl} title="Share artifact" onClose={artifactShare.dismiss} />
      )}
      {settingsOpen && (
        <SettingsModal
          isImpersonating={Boolean(impersonator)}
          token={token}
          onClose={() => setSettingsOpen(false)}
          onLogout={logout}
          skills={skills}
          selectedSources={selectedSources}
          onConnectionsChange={() => setIntegrationsReloadKey(key => key + 1)}
          push={push}
        />
      )}
      {artifactsOpen && (
        <ArtifactsModal
          token={token}
          onClose={() => setArtifactsOpen(false)}
          onLogout={logout}
          onDeleted={handleArtifactDeleted}
        />
      )}
      {botForm && (
        <BotFormModal
          bot={botForm === BOT_FORM_EDIT ? bot : null}
          token={token}
          onClose={() => setBotForm(null)}
          onLogout={logout}
          onCreated={handleBotCreated}
          onUpdated={handleBotUpdated}
          onDeleted={handleBotDeleted}
        />
      )}
      {sourcesOpen && (
        <SourcesSheet
          selectedSources={selectedSources}
          onToggleSource={toggleSource}
          selectedProfile={selectedProfile}
          onSelectProfile={handleProfileChange}
          repos={repos}
          integrations={integrations}
          onClose={() => setSourcesOpen(false)}
        />
      )}
    </div>
  )
}

import { useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth/useAuth.js'
import { useVideo } from '../../hooks/useVideo/useVideo.js'
import { useVideoActions } from './hooks/useVideoActions/useVideoActions.js'
import { useVersionSelection } from './hooks/useVersionSelection/useVersionSelection.js'
import { useStoryboardEditor } from './hooks/useStoryboardEditor/useStoryboardEditor.js'
import { useStudioStep } from './hooks/useStudioStep/useStudioStep.js'
import { useInstantDraft } from './hooks/useInstantDraft/useInstantDraft.js'
import { useSceneVoice } from './hooks/useSceneVoice/useSceneVoice.js'
import { ROUTES } from '../../router/constants.js'
import StudioHeader from './StudioHeader/StudioHeader.jsx'
import VideoConversation from './VideoConversation/VideoConversation.jsx'
import StudioPanel from './StudioPanel/StudioPanel.jsx'
import ExportActions from './ExportActions/ExportActions.jsx'
import ShareModal from '../../common/ShareModal/ShareModal.jsx'
import { VIDEO_BRIEF_FOCUS, VIDEO_STAGES, VIDEO_STEPS } from '../../constants.js'
import { VERSION_STATUSES, isComposing } from './version-state.js'
import './VideoStudio.css'

const PANEL_LABELS = { [VIDEO_STEPS.VIDEO]: 'Video', [VIDEO_STEPS.STORYBOARD]: 'Storyboard' }

export default function VideoStudio({ id }) {
  const { token, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const { video, loading, error, replaceVideo, reload } = useVideo(token, id, logout)
  const actions = useVideoActions({ token, id, onLogout: logout, onVideo: replaceVideo, onVariant: handleVariant })
  const selection = useVersionSelection(video?.versions)
  const editor = useStoryboardEditor({ token, video, onVideo: replaceVideo, onLogout: logout })
  const voice = useSceneVoice({ token, videoId: id, editor, reloadVideo: reload, onLogout: logout })
  const { step, selectStep, resetStep } = useStudioStep(video, location.state?.step)
  const busy = actions.busy || editor.isBusy
  const draft = useInstantDraft()
  const attachInputRef = useRef(null)
  const [canAttach, setCanAttach] = useState(true)

  function handleVariant(variant) {
    navigate(ROUTES.VIDEO.replace(':id', variant.id))
  }

  function handleSend(message) {
    return editor.saveThen(() => draft.sendWith(message, actions.sendMessage))
  }

  function openBrief(focus = null) {
    navigate(ROUTES.VIDEO_BRIEF.replace(':id', id), { state: { focus } })
  }

  function handleStep(next) {
    if (next === VIDEO_STEPS.BRIEF) return editor.saveThen(openBrief)

    selectStep(next)
  }

  function handleAddRepo() {
    return editor.saveThen(() => openBrief(VIDEO_BRIEF_FOCUS.REPOS))
  }

  function handleAttachFiles() {
    attachInputRef.current.scrollIntoView({ block: 'center' })
    attachInputRef.current.click()
  }

  function handleRedraft() {
    return editor.saveThen(actions.redraft)
  }

  function generateFromTheStoryboard() {
    resetStep()

    return actions.generate()
  }

  function handleGenerate() {
    return editor.saveThen(generateFromTheStoryboard)
  }

  async function handleDelete() {
    if (await actions.remove()) navigate(ROUTES.VIDEOS)
  }

  if (loading) return <p className="video-studio__notice">Loading the video…</p>
  if (!video) {
    return (
      <div className="video-studio__notice">
        <p className="alert alert--error">{error}</p>
        <Link to={ROUTES.VIDEOS}>Back to videos</Link>
      </div>
    )
  }

  const isProduction = video.stage === VIDEO_STAGES.PRODUCTION

  return (
    <div className="video-studio">
      <StudioHeader
        video={video}
        durationSeconds={editor.durationSeconds}
        step={step}
        busy={busy}
        onStep={handleStep}
        onDelete={handleDelete}
      >
        {isProduction && (
          <VersionActions
            video={video}
            selection={selection}
            token={token}
            onLogout={logout}
            busy={busy}
            actions={actions}
          />
        )}
      </StudioHeader>

      {actions.error && <p className="alert alert--error video-studio__alert">{actions.error}</p>}

      <div className={`video-studio__columns${step === VIDEO_STEPS.VIDEO ? ' video-studio__columns--video' : ''}`}>
        <VideoConversation
          video={video}
          token={token}
          instants={draft.instants}
          onRemoveInstant={draft.remove}
          onLogout={logout}
          busy={busy}
          onSend={handleSend}
          onRetry={handleRedraft}
          attachInputRef={attachInputRef}
          onAttachableChange={setCanAttach}
        />

        <section className="video-studio__panel" aria-label={PANEL_LABELS[step]}>
          <StudioPanel
            video={video}
            step={step}
            selection={selection}
            token={token}
            onLogout={logout}
            busy={busy}
            actions={actions}
            editor={editor}
            voice={voice}
            onGenerate={handleGenerate}
            onAddRepo={handleAddRepo}
            onAttachFiles={handleAttachFiles}
            canAttachFiles={canAttach}
            comments={draft}
          />
        </section>
      </div>

      {actions.shareUrl && <ShareModal url={actions.shareUrl} title="Share this video" onClose={actions.closeShare} />}
    </div>
  )
}

function VersionActions({ video, selection, token, onLogout, busy, actions }) {
  const { version, latest } = selection

  if (!version) return null
  if (version === latest && isComposing(version)) {
    return (
      <button type="button" className="btn btn--secondary" disabled={busy} onClick={actions.cancel}>
        Stop
      </button>
    )
  }

  if (version.status !== VERSION_STATUSES.READY) return null

  return (
    <ExportActions
      key={version.version}
      video={video}
      version={version}
      token={token}
      onLogout={onLogout}
      busy={busy}
      actions={actions}
    />
  )
}

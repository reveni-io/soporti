import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth/useAuth.js'
import { useRepos } from '../../hooks/useRepos/useRepos.js'
import { useAuthedResource } from '../../hooks/useAuthedResource/useAuthedResource.js'
import { getVideoStoryTools, getVoiceConfig } from '../../services/services.js'
import { useBriefForm } from './hooks/useBriefForm/useBriefForm.js'
import { useAttachments } from '../../hooks/useAttachments/useAttachments.js'
import { ROUTES } from '../../router/constants.js'
import { VIDEO_STEPS } from '../../constants.js'
import Icon from '../../common/Icon/Icon.jsx'
import VideoSteps from '../../common/VideoSteps/VideoSteps.jsx'
import IdeaPanel from './IdeaPanel/IdeaPanel.jsx'
import RepoPicker from './RepoPicker/RepoPicker.jsx'
import BriefOptions from './BriefOptions/BriefOptions.jsx'
import './VideoBrief.css'

const BACK_ICON_SIZE = 20
const NO_STORY_TOOLS = []

export default function VideoBrief() {
  const { token, logout } = useAuth()
  const navigate = useNavigate()
  const { repos, loading: reposLoading, error: reposError } = useRepos(token, logout)
  const form = useBriefForm({ token, onLogout: logout, onCreated: handleCreated })
  const { fields, errors } = form
  const uploads = useBriefAttachments(token, logout)
  const storyTools = useAuthedResource(getVideoStoryTools, { key: 'storyTools', token, initialValue: NO_STORY_TOOLS })
  const voice = useAuthedResource(getVoiceConfig, { key: 'voice', token, initialValue: null })

  function handleCreated(video) {
    navigate(ROUTES.VIDEO.replace(':id', video.id))
  }

  function handleSubmit(event) {
    event.preventDefault()
    form.submit(uploads.attachments)
  }

  return (
    <div className="video-brief">
      <header className="video-brief__bar">
        <div className="video-brief__start">
          <Link className="video-brief__back page-back" to={ROUTES.VIDEOS} aria-label="Back to videos">
            <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
            <span className="page-back__label">&larr; Videos</span>
          </Link>
          <span className="video-brief__rule" aria-hidden="true" />
          <h1 className="video-brief__title">New video</h1>
        </div>
        <div className="video-brief__steps">
          <VideoSteps current={VIDEO_STEPS.BRIEF} />
        </div>
        <div className="video-brief__end" />
      </header>

      <form onSubmit={handleSubmit} noValidate>
        <fieldset className="video-brief__body" disabled={form.submitting}>
          <div className="video-brief__main">
            <IdeaPanel
              idea={fields.idea}
              source={form.source.card}
              storyTools={storyTools}
              error={errors.idea ?? form.source.error}
              isCreating={form.isCreating}
              uploads={uploads}
              token={token}
              onIdeaChange={form.setIdea}
              onIdeaPaste={form.pasteIdea}
            />
            {form.error && <p className="alert alert--error">{form.error}</p>}
            <RepoPicker
              repos={repos}
              loading={reposLoading}
              error={reposError}
              selected={fields.repos}
              lockedRepo={form.source.pullRequest?.repo ?? null}
              path={fields.path}
              selectionError={errors.repos}
              candidates={form.candidates}
              isNoMatch={form.isNoRepoMatch}
              onToggle={form.toggleRepo}
              onPathChange={value => form.setField('path', value)}
            />
          </div>

          <div className="video-brief__options">
            <BriefOptions
              fields={fields}
              canSpeak={voice?.speechReady === true}
              isFilling={form.isFilling}
              isFilledIn={form.isFilledIn}
              onChange={form.setField}
            />
          </div>
        </fieldset>
      </form>
    </div>
  )
}

import { Link, useNavigate } from 'react-router-dom'
import { useRepos } from '../../../hooks/useRepos/useRepos.js'
import { useAuthedResource } from '../../../hooks/useAuthedResource/useAuthedResource.js'
import { getVideoStoryTools, getVoiceConfig } from '../../../services/services.js'
import { useBriefForm } from '../hooks/useBriefForm/useBriefForm.js'
import { useAttachments } from '../../../hooks/useAttachments/useAttachments.js'
import { describeBriefEdit } from '../brief-edit.js'
import { ROUTES } from '../../../router/constants.js'
import { ACTIVE_VIDEO_STATUSES, VIDEO_STAGES, VIDEO_STEPS } from '../../../constants.js'
import Icon from '../../../common/Icon/Icon.jsx'
import VideoSteps from '../../../common/VideoSteps/VideoSteps.jsx'
import IdeaPanel from '../IdeaPanel/IdeaPanel.jsx'
import RepoPicker from '../RepoPicker/RepoPicker.jsx'
import BriefOptions from '../BriefOptions/BriefOptions.jsx'
import './BriefForm.css'

const BACK_ICON_SIZE = 20
const NOTICE_ICON_SIZE = 18
const NO_STORY_TOOLS = []
const NO_STEPS = []
const STORYBOARD_STEPS = [VIDEO_STEPS.STORYBOARD]
const PRODUCTION_STEPS = [VIDEO_STEPS.STORYBOARD, VIDEO_STEPS.VIDEO]
const BUSY_WARNINGS = {
  [VIDEO_STAGES.DRAFTING]: 'Soporti is drafting the storyboard. Save your changes once it is ready.',
  [VIDEO_STAGES.PRODUCTION]:
    'A version of the video is being made. Save your changes once it is ready, or stop it from the video.',
}

function reachableSteps(video) {
  if (!video) return NO_STEPS

  return video.stage === VIDEO_STAGES.PRODUCTION ? PRODUCTION_STEPS : STORYBOARD_STEPS
}

function busyWarning(video) {
  if (!ACTIVE_VIDEO_STATUSES.includes(video.status)) return null

  return BUSY_WARNINGS[video.stage]
}

export default function BriefForm({ video = null, token, onLogout }) {
  const navigate = useNavigate()
  const { repos, loading: reposLoading, error: reposError } = useRepos(token, onLogout)
  const form = useBriefForm({ token, onLogout, onSaved: handleSaved, video })
  const { fields, errors } = form
  const uploads = useAttachments(token, onLogout, video?.brief.attachments)
  const storyTools = useAuthedResource(getVideoStoryTools, { key: 'storyTools', token, initialValue: NO_STORY_TOOLS })
  const voice = useAuthedResource(getVoiceConfig, { key: 'voice', token, initialValue: null })
  const edit = video ? describeBriefEdit(video, form.toBrief(uploads.attachments)) : null

  function openStudio(id, step) {
    navigate(ROUTES.VIDEO.replace(':id', id), { state: { step } })
  }

  function handleSaved(saved) {
    openStudio(saved.id, video ? VIDEO_STEPS.STORYBOARD : null)
  }

  function handleStep(step) {
    openStudio(video.id, step)
  }

  function handleSubmit(event) {
    event.preventDefault()
    form.submit(uploads.attachments)
  }

  return (
    <div className="brief-form">
      <header className={`brief-form__bar${video ? ' brief-form__bar--edit' : ''}`}>
        <div className="brief-form__start">
          <Link className="brief-form__back page-back" to={ROUTES.VIDEOS} aria-label="Back to videos">
            <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
            <span className="page-back__label">&larr; Videos</span>
          </Link>
          <span className="brief-form__rule" aria-hidden="true" />
          <h1 className="brief-form__title">{video ? video.title : 'New video'}</h1>
        </div>
        <div className="brief-form__steps">
          <VideoSteps current={VIDEO_STEPS.BRIEF} reachable={reachableSteps(video)} onSelect={handleStep} />
        </div>
        <div className="brief-form__end" />
      </header>

      <form onSubmit={handleSubmit} noValidate>
        <fieldset className="brief-form__body" disabled={form.submitting}>
          <div className="brief-form__main">
            <IdeaPanel
              idea={fields.idea}
              source={form.source.card}
              storyTools={storyTools}
              error={form.ideaError}
              isSaving={form.isSaving}
              saveLabel={edit?.saveLabel ?? null}
              notice={video && <EditNotices notice={edit.notice} warning={busyWarning(video)} />}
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
              lockedRepo={form.lockedRepo}
              path={fields.path}
              selectionError={errors.repos}
              candidates={form.candidates}
              isNoMatch={form.isNoRepoMatch}
              onToggle={form.toggleRepo}
              onPathChange={value => form.setField('path', value)}
            />
          </div>

          <div className="brief-form__options">
            <BriefOptions
              fields={fields}
              canSpeak={voice?.speechReady === true || video?.brief.voiceover === true}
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

function EditNotices({ notice, warning }) {
  return (
    <>
      {warning && <p className="alert alert--warning">{warning}</p>}
      <p className="note brief-form__impact" role="status">
        <Icon name="refresh" size={NOTICE_ICON_SIZE} />
        <span>{notice}</span>
      </p>
    </>
  )
}

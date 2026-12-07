import { useState } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import { SCHEDULE_STATUS_ERROR, SCHEDULE_TITLE_MAX_LENGTH } from '../../../../constants.js'
import { ACTION_RUN, ACTION_SAVE } from '../../hooks/useScheduleActions/useScheduleActions.js'
import { useScheduleEditor } from '../../hooks/useScheduleEditor/useScheduleEditor.js'
import { useScheduleRuns } from '../../hooks/useScheduleRuns/useScheduleRuns.js'
import { toggleSourceSelection } from '../../source-selection.js'
import CadencePicker from '../CadencePicker/CadencePicker.jsx'
import ProfileField from '../ProfileField/ProfileField.jsx'
import QuestionField from '../QuestionField/QuestionField.jsx'
import SourcesField from '../SourcesField/SourcesField.jsx'
import { formatMoment, timezoneCity } from '../run-times.js'
import { scheduleName } from '../schedule-draft.js'
import { runsReloadKey, sharedWithLabel } from '../schedule-status.js'
import EditorTopbar from './EditorTopbar/EditorTopbar.jsx'
import ScheduleRuns from './ScheduleRuns/ScheduleRuns.jsx'
import ShareScheduleModal from './ShareScheduleModal/ShareScheduleModal.jsx'
import './ScheduleEditor.css'

const CARD_ICON_SIZE = 16
const NOTICE_ICON_SIZE = 18
const APPLE_PLATFORM_RE = /Mac|iPhone|iPad/
const SAVE_SHORTCUT_LABEL = APPLE_PLATFORM_RE.test(navigator.userAgent) ? '⌘S' : 'Ctrl+S'
const RUNS_HINT = 'each one is a conversation in your sidebar'
const RUNNING_NOTE = 'You can leave this page: the answer lands in your sidebar.'

function scheduleMoment(schedule, instant) {
  return formatMoment(instant, { timezone: schedule.timezone })
}

export default function ScheduleEditor({
  token,
  onLogout,
  schedule,
  drafts,
  integrations,
  repos,
  isJustCreated,
  onChanged,
  onDeleted,
  onOpenConversation,
}) {
  const editor = useScheduleEditor({ token, schedule, drafts, onLogout, onChanged, onDeleted })
  const runs = useScheduleRuns(token, schedule.id, { reloadKey: runsReloadKey(schedule), onLogout })
  const [isShareOpen, setIsShareOpen] = useState(false)
  const { draft, update } = editor
  const hasFailed = schedule.lastStatus === SCHEDULE_STATUS_ERROR && !schedule.running

  return (
    <section className="schedule-page schedule-editor" aria-label={scheduleName(schedule)}>
      <EditorTopbar schedule={schedule} editor={editor} onShare={() => setIsShareOpen(true)} />

      <div className="schedule-page__scroll">
        <div className="schedule-page__body">
          {isJustCreated && <CreatedNote schedule={schedule} editor={editor} />}
          {hasFailed && <FailureNotice schedule={schedule} editor={editor} />}
          {editor.error && (
            <p className="alert alert--error" role="alert">
              {editor.error}
            </p>
          )}

          <div className="schedule-editor__identity">
            <input
              className="schedule-editor__name"
              type="text"
              aria-label="Name"
              placeholder="Name this query"
              value={draft.title}
              maxLength={SCHEDULE_TITLE_MAX_LENGTH}
              onChange={event => update({ title: event.target.value })}
            />
            <RunSummary schedule={schedule} runs={runs.runs} onOpenConversation={onOpenConversation} />
          </div>

          <section className="schedule-card" aria-labelledby="schedule-editor-question">
            <h3 id="schedule-editor-question" className="schedule-card__title">
              <Icon name="edit" size={CARD_ICON_SIZE} />
              What Soporti asks itself
            </h3>
            <QuestionField value={draft.question} onChange={question => update({ question })} />
          </section>
          <p className="schedule-editor__hint">
            Periods like “the last 24 hours” are measured from the moment each run starts, in{' '}
            {timezoneCity(draft.timezone)} time.
          </p>

          <section className="schedule-card" aria-labelledby="schedule-editor-when">
            <h3 id="schedule-editor-when" className="schedule-card__title">
              <Icon name="clock" size={CARD_ICON_SIZE} />
              When
            </h3>
            <CadencePicker draft={draft} onChange={update} />
          </section>

          <div className="schedule-editor__pair">
            <section className="schedule-card" aria-labelledby="schedule-editor-sources">
              <h3 id="schedule-editor-sources" className="schedule-card__title">
                <Icon name="database" size={CARD_ICON_SIZE} />
                Sources
              </h3>
              <SourcesField
                sources={draft.sources}
                profile={draft.profile}
                onToggleSource={source => update({ sources: toggleSourceSelection(draft.sources, source) })}
                onSelectProfile={profile => update({ profile })}
                integrations={integrations}
                repos={repos}
              />
            </section>
            <section className="schedule-card" aria-labelledby="schedule-editor-profile">
              <h3 id="schedule-editor-profile" className="schedule-card__title">
                <Icon name="headset" size={CARD_ICON_SIZE} />
                Answer for
              </h3>
              <ProfileField profile={draft.profile} onChange={profile => update({ profile })} />
            </section>
          </div>

          <ScheduleRuns
            runs={runs.runs}
            loading={runs.loading}
            error={runs.error}
            isRunning={schedule.running}
            timezone={schedule.timezone}
            hint={RUNS_HINT}
            runningNote={RUNNING_NOTE}
            onOpen={onOpenConversation}
          />
        </div>
      </div>

      {editor.isDirty && <UnsavedBar editor={editor} />}
      {!editor.isDirty && editor.isSavedNoticeVisible && <SavedNotice schedule={schedule} />}
      {isShareOpen && (
        <ShareScheduleModal
          token={token}
          schedule={schedule}
          onChanged={onChanged}
          onLogout={onLogout}
          onClose={() => setIsShareOpen(false)}
        />
      )}
    </section>
  )
}

function RunSummary({ schedule, runs, onOpenConversation }) {
  return (
    <p className="schedule-editor__meta">
      {schedule.sharedCount > 0 && (
        <span className="badge badge--success">{sharedWithLabel(schedule.sharedCount)}</span>
      )}
      <LastRun schedule={schedule} runs={runs} onOpenConversation={onOpenConversation} />
    </p>
  )
}

function LastRun({ schedule, runs, onOpenConversation }) {
  if (!schedule.lastRunAt) return <span>Not run yet</span>

  const [lastRun] = runs

  return (
    <>
      <span>Last run {scheduleMoment(schedule, schedule.lastRunAt)}</span>
      {lastRun && (
        <>
          <span aria-hidden="true">·</span>
          <button type="button" className="schedule-editor__link" onClick={() => onOpenConversation(lastRun.id)}>
            Open the last answer
          </button>
        </>
      )}
    </>
  )
}

function CreatedNote({ schedule, editor }) {
  const isRunning = schedule.running || editor.pending === ACTION_RUN

  return (
    <div className="schedule-editor__notice schedule-editor__notice--created" role="status">
      <Icon name="check" size={NOTICE_ICON_SIZE} className="schedule-editor__notice-icon" />
      <p className="schedule-editor__notice-text">
        <strong>{scheduleName(schedule)}</strong> is scheduled. First run {scheduleMoment(schedule, schedule.nextRunAt)}
        . Each answer appears in your sidebar, ready to keep chatting.
      </p>
      {!isRunning && (
        <button type="button" className="btn btn--secondary btn--sm" onClick={editor.runNow}>
          Run it now to try it
        </button>
      )}
    </div>
  )
}

function FailureNotice({ schedule, editor }) {
  const retry = schedule.paused
    ? 'It is paused, so it will not try again.'
    : `It will try again ${scheduleMoment(schedule, schedule.nextRunAt)}.`

  return (
    <div className="schedule-editor__notice schedule-editor__notice--failed" role="alert">
      <Icon name="alert" size={NOTICE_ICON_SIZE} className="schedule-editor__notice-icon" />
      <div className="schedule-editor__notice-text">
        <p>
          <strong>Needs attention.</strong> The last run failed {scheduleMoment(schedule, schedule.lastRunAt)}. {retry}
        </p>
        {schedule.lastError && <p className="schedule-editor__error-detail">{schedule.lastError}</p>}
      </div>
      <button
        type="button"
        className="btn btn--secondary btn--sm"
        disabled={editor.pending !== null}
        onClick={editor.runNow}
      >
        Run again
      </button>
    </div>
  )
}

function UnsavedBar({ editor }) {
  const isSaving = editor.pending === ACTION_SAVE

  return (
    <div className="schedule-editor__unsaved" role="status">
      <span className="schedule-editor__unsaved-dot" aria-hidden="true" />
      <span className="schedule-editor__unsaved-title">Unsaved changes</span>
      <span className="schedule-editor__unsaved-text">
        {editor.problem ?? 'The next run still uses the saved version.'}
      </span>
      <button type="button" className="btn btn--secondary btn--sm" onClick={editor.discard} disabled={isSaving}>
        Discard
      </button>
      <button
        type="button"
        className="btn btn--primary btn--sm"
        onClick={editor.save}
        disabled={Boolean(editor.problem) || isSaving}
      >
        {isSaving ? 'Saving…' : 'Save changes'}
        <kbd className="schedule-editor__kbd">{SAVE_SHORTCUT_LABEL}</kbd>
      </button>
    </div>
  )
}

function SavedNotice({ schedule }) {
  const detail = schedule.paused
    ? 'paused, it will not run'
    : `next run ${scheduleMoment(schedule, schedule.nextRunAt)}`

  return (
    <div className="schedule-editor__unsaved schedule-editor__unsaved--saved" role="status">
      <Icon name="check" size={CARD_ICON_SIZE} />
      <span className="schedule-editor__unsaved-title">Saved</span>
      <span className="schedule-editor__unsaved-text">· {detail}</span>
    </div>
  )
}

import { useState } from 'react'
import Icon from '../../../../common/Icon/Icon.jsx'
import { PROFILE_OPTIONS, SCHEDULE_STATUS_ERROR } from '../../../../constants.js'
import { describeSchedule } from '../../describe-schedule.js'
import { useScheduleActions } from '../../hooks/useScheduleActions/useScheduleActions.js'
import { useScheduleRuns } from '../../hooks/useScheduleRuns/useScheduleRuns.js'
import EditorTopbar from '../ScheduleEditor/EditorTopbar/EditorTopbar.jsx'
import ScheduleRuns from '../ScheduleEditor/ScheduleRuns/ScheduleRuns.jsx'
import SourcesField from '../SourcesField/SourcesField.jsx'
import { timezoneCity } from '../run-times.js'
import { scheduleName } from '../schedule-draft.js'
import RunAnswerModal from './RunAnswerModal/RunAnswerModal.jsx'
import './SharedSchedule.css'

const CARD_ICON_SIZE = 16
const RUNNING_NOTE = 'You can leave this page: the answer will be listed here.'

function runsKey(schedule) {
  return `${schedule.lastRunAt}:${schedule.running}`
}

function failureText(schedule) {
  return schedule.lastError ? `The last run failed: ${schedule.lastError}` : 'The last run failed.'
}

function profileOption(profile) {
  return PROFILE_OPTIONS.find(option => option.id === profile) ?? PROFILE_OPTIONS[0]
}

export default function SharedSchedule({ token, onLogout, schedule, integrations, onChanged }) {
  const actions = useScheduleActions({ token, schedule, onLogout, onChanged })
  const runs = useScheduleRuns(token, schedule.id, { reloadKey: runsKey(schedule), onLogout })
  const [openRunId, setOpenRunId] = useState(null)
  const openRun = runs.runs.find(run => run.id === openRunId) ?? null
  const hasFailed = schedule.lastStatus === SCHEDULE_STATUS_ERROR && !schedule.running
  const profile = profileOption(schedule.profile)

  return (
    <section className="schedule-page shared-schedule" aria-label={scheduleName(schedule)}>
      <EditorTopbar schedule={schedule} editor={actions} />

      <div className="schedule-page__scroll">
        <div className="schedule-page__body">
          {actions.error && (
            <p className="alert alert--error" role="alert">
              {actions.error}
            </p>
          )}
          {hasFailed && (
            <p className="alert alert--error" role="alert">
              {failureText(schedule)}
            </p>
          )}

          <div className="shared-schedule__identity">
            <h2 className="shared-schedule__name">{scheduleName(schedule)}</h2>
            <p className="shared-schedule__meta">
              <span className="badge">Shared by {schedule.ownerName}</span>
              <span>
                Only {schedule.ownerName} can change or delete it. You can pause it, run it now and read every answer.
              </span>
            </p>
          </div>

          <section className="schedule-card" aria-labelledby="shared-schedule-question">
            <h3 id="shared-schedule-question" className="schedule-card__title">
              <Icon name="edit" size={CARD_ICON_SIZE} />
              What Soporti asks itself
            </h3>
            <p className="shared-schedule__question">{schedule.question}</p>
          </section>

          <section className="schedule-card" aria-labelledby="shared-schedule-when">
            <h3 id="shared-schedule-when" className="schedule-card__title">
              <Icon name="clock" size={CARD_ICON_SIZE} />
              When
            </h3>
            <p className="shared-schedule__text">
              {describeSchedule(schedule)}, {timezoneCity(schedule.timezone)} time.
            </p>
          </section>

          <div className="shared-schedule__pair">
            <section className="schedule-card" aria-labelledby="shared-schedule-sources">
              <h3 id="shared-schedule-sources" className="schedule-card__title">
                <Icon name="database" size={CARD_ICON_SIZE} />
                Sources
              </h3>
              <SourcesField sources={schedule.sources} integrations={integrations} isReadOnly />
            </section>
            <section className="schedule-card" aria-labelledby="shared-schedule-profile">
              <h3 id="shared-schedule-profile" className="schedule-card__title">
                <Icon name="headset" size={CARD_ICON_SIZE} />
                Answer for
              </h3>
              <p className="shared-schedule__text">{profile.label}</p>
              <p className="shared-schedule__hint">{profile.hint}.</p>
            </section>
          </div>

          <ScheduleRuns
            runs={runs.runs}
            loading={runs.loading}
            error={runs.error}
            isRunning={schedule.running}
            timezone={schedule.timezone}
            hint={`the answers land in ${schedule.ownerName}'s chat`}
            runningNote={RUNNING_NOTE}
            onOpen={setOpenRunId}
          />
        </div>
      </div>

      {openRun && (
        <RunAnswerModal
          token={token}
          scheduleId={schedule.id}
          run={openRun}
          timezone={schedule.timezone}
          onLogout={onLogout}
          onClose={() => setOpenRunId(null)}
        />
      )}
    </section>
  )
}

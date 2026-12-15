import { Link } from 'react-router-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import { SCHEDULE_TITLE_MAX_LENGTH } from '../../../../constants.js'
import { ROUTES } from '../../../../router/constants.js'
import { describeSchedule } from '../../describe-schedule.js'
import { useScheduleCreate } from '../../hooks/useScheduleCreate/useScheduleCreate.js'
import { toggleSourceSelection } from '../../source-selection.js'
import CadencePicker from '../CadencePicker/CadencePicker.jsx'
import InputField from '../InputField/InputField.jsx'
import ProfileField from '../ProfileField/ProfileField.jsx'
import QuestionField from '../QuestionField/QuestionField.jsx'
import ScheduleExamples from '../ScheduleExamples/ScheduleExamples.jsx'
import SourcesField from '../SourcesField/SourcesField.jsx'
import { upcomingRuns } from '../run-times.js'
import { missingSourceNote } from '../schedule-input.js'
import './ScheduleCreate.css'

const QUESTION_PLACEHOLDER =
  'e.g. Which payments failed in the last 24 hours? Group them by merchant and flag any with more than 5 failures.'
const BACK_ICON_SIZE = 20
const EXAMPLES_ICON_SIZE = 14

function summaryTitle(draft) {
  const name = draft.title.trim()

  return name ? `“${name}”` : 'Your scheduled query'
}

function summaryText(draft, problem) {
  if (problem) return problem

  const [firstRun] = upcomingRuns(draft, { count: 1 })
  return `${describeSchedule(draft)}. First run ${firstRun}.`
}

export default function ScheduleCreate({
  token,
  onLogout,
  drafts,
  defaults,
  integrations,
  repos,
  onCreated,
  onCancel,
}) {
  const create = useScheduleCreate({ token, defaults, drafts, onLogout, onCreated })
  const { draft, update } = create

  function handleSubmit(event) {
    event.preventDefault()
    create.create()
  }

  return (
    <form className="schedule-page schedule-create" onSubmit={handleSubmit}>
      <header className="schedule-page__topbar">
        <Link
          className="page-back schedule-page__back"
          to={ROUTES.SCHEDULES}
          aria-label="Back to the scheduled queries"
        >
          <Icon name="arrow-left" size={BACK_ICON_SIZE} className="page-back__icon" />
        </Link>
        <span className="schedule-create__heading">New scheduled query</span>
        <span className="schedule-create__subheading">· nothing runs until you create it</span>
        <button type="button" className="btn btn--secondary btn--sm schedule-page__end" onClick={onCancel}>
          Cancel
        </button>
      </header>

      <div className="schedule-page__scroll">
        <div className="schedule-page__body">
          <section className="schedule-create__step" aria-labelledby="schedule-create-what">
            <span className="schedule-create__step-label">1 · What</span>
            <h1 id="schedule-create-what" className="schedule-create__title">
              What should Soporti check for you?
            </h1>
            <p className="schedule-create__lead">
              Write it the way you would ask in the chat. Every run answers it from scratch and saves the answer as a
              new conversation.
            </p>
            <div className="schedule-card">
              <input
                className="schedule-create__name"
                type="text"
                aria-label="Name (optional)"
                placeholder="Name it (optional)"
                value={draft.title}
                maxLength={SCHEDULE_TITLE_MAX_LENGTH}
                onChange={event => update({ title: event.target.value })}
              />
              <QuestionField
                value={draft.question}
                onChange={question => update({ question })}
                placeholder={QUESTION_PLACEHOLDER}
                autoFocus
              />
            </div>
            <p className="schedule-create__examples-label">
              <Icon name="spark" size={EXAMPLES_ICON_SIZE} />
              Or start from an example. It fills in the question and the schedule.
            </p>
            <ScheduleExamples onPick={create.pickExample} selectedQuestion={draft.question} />
          </section>

          <section className="schedule-create__step" aria-labelledby="schedule-create-input">
            <span className="schedule-create__step-label">2 · Input</span>
            <h2 id="schedule-create-input" className="schedule-create__title schedule-create__title--small">
              Should Soporti fetch the items first?
            </h2>
            <InputField
              token={token}
              onLogout={onLogout}
              input={draft.input}
              frequency={draft.frequency}
              sourcesNote={missingSourceNote(draft.input, draft.sources)}
              onChange={input => update({ input })}
            />
          </section>

          <section className="schedule-create__step" aria-labelledby="schedule-create-when">
            <span className="schedule-create__step-label">3 · When</span>
            <h2 id="schedule-create-when" className="schedule-create__title schedule-create__title--small">
              How often should it run?
            </h2>
            <CadencePicker draft={draft} onChange={update} />
          </section>

          <section className="schedule-create__step" aria-labelledby="schedule-create-with">
            <span className="schedule-create__step-label">4 · With</span>
            <h2 id="schedule-create-with" className="schedule-create__title schedule-create__title--small">
              Where should it look?
            </h2>
            <SourcesField
              sources={draft.sources}
              profile={draft.profile}
              onToggleSource={source => update({ sources: toggleSourceSelection(draft.sources, source) })}
              onSelectProfile={profile => update({ profile })}
              integrations={integrations}
              repos={repos}
            />
            <div className="schedule-create__profile">
              <span className="schedule-create__profile-label">Answer for</span>
              <ProfileField profile={draft.profile} onChange={profile => update({ profile })} />
            </div>
          </section>

          <div className="schedule-card schedule-create__summary">
            <div className="schedule-create__summary-text">
              <p className="schedule-create__summary-title">{summaryTitle(draft)}</p>
              <p className="schedule-create__summary-detail">{summaryText(draft, create.problem)}</p>
            </div>
            <button
              type="submit"
              className="btn btn--primary schedule-create__submit"
              disabled={Boolean(create.problem) || create.isCreating}
            >
              {create.isCreating ? 'Creating…' : 'Create scheduled query'}
            </button>
            {create.error && (
              <p className="alert alert--error schedule-create__error" role="alert">
                {create.error}
              </p>
            )}
          </div>
        </div>
      </div>
    </form>
  )
}

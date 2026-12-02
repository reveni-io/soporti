import Icon from '../../../common/Icon/Icon.jsx'
import { PERCENT } from '../../../constants.js'
import { VERSIONED_SET_FIELDS, projectLabels } from '../jev-projects.js'
import NumberField from '../NumberField/NumberField.jsx'
import QuestionCard from './QuestionCard/QuestionCard.jsx'
import {
  customQuestion,
  removeAt,
  replaceAt,
  toFraction,
  toggleMinConfidence,
  toPercent,
  yesNoQuestion,
} from './question-set.js'
import './QuestionSetEditor.css'

const ICON_SIZE = 16
const LEVEL_MIN_PERCENT = 0
const LEVEL_STEP_PERCENT = 5

function versionedPart(set) {
  return JSON.stringify(VERSIONED_SET_FIELDS.map(field => set[field] ?? null))
}

export default function QuestionSetEditor({ project, state }) {
  const labels = projectLabels(project)
  const set = state.draft.set
  const setVersion = state.document.setVersion
  const bumps = versionedPart(state.document.data.set) !== versionedPart(set)

  function updateSet(field, value) {
    state.updateDraft(draft => ({ ...draft, set: { ...draft.set, [field]: value } }))
  }

  function handleQuestionChange(index, question) {
    updateSet('questions', replaceAt(set.questions, index, question))
  }

  function handleDeleteQuestion(index) {
    updateSet('questions', removeAt(set.questions, index))
  }

  function handleAddQuestion(question) {
    updateSet('questions', [...set.questions, question])
  }

  return (
    <>
      <h3 className="admin__subsection-title">
        Questions ({set.questions.length}){' '}
        <span className={`badge ${bumps ? 'badge--warning' : ''}`}>
          set version {setVersion}
          {bumps && ` → ${setVersion + 1} on save`}
        </span>
      </h3>
      <p className="admin__muted">
        Write a question and the answers Jev can choose from. Yes / No works, and so does any list you need. Then say
        what each answer means.
      </p>
      {set.questions.length === 0 && <p className="admin__muted">No questions yet. Add the first one.</p>}

      {set.questions.map((question, index) => (
        <QuestionCard
          key={question.id}
          number={index + 1}
          question={question}
          onChange={updated => handleQuestionChange(index, updated)}
          onDelete={() => handleDeleteQuestion(index)}
        />
      ))}

      <div className="question-set__add">
        <button className="btn btn--secondary" type="button" onClick={() => handleAddQuestion(yesNoQuestion())}>
          <Icon name="plus" size={ICON_SIZE} />
          Yes / No question
        </button>
        <button className="btn btn--secondary" type="button" onClick={() => handleAddQuestion(customQuestion())}>
          <Icon name="plus" size={ICON_SIZE} />
          Question with my own answers
        </button>
      </div>

      <UnsureField
        minConfidence={set.minConfidence}
        onChange={minConfidence => updateSet('minConfidence', minConfidence)}
      />

      <div className="note question-set__rules">
        <strong>How this guard decides</strong>
        <ul>
          <li>A question warns when Jev picks an answer marked Warn, or gives no answer.</li>
          {set.minConfidence !== null && (
            <li>It also warns when Jev is less than {toPercent(set.minConfidence)}% sure of its answer.</li>
          )}
          <li>If any question warns, the guard warns. A guard never blocks anything: a person decides.</li>
        </ul>
      </div>

      <details className="question-set__advanced">
        <summary>Advanced settings</summary>
        <div key={`${state.document.rev}-${state.restoredFrom}`} className="question-set__fields">
          <NumberField
            label="Timeout (s)"
            value={set.timeoutSeconds}
            onChange={value => updateSet('timeoutSeconds', value)}
          />
          <NumberField label="Daily limit" value={set.dailyLimit} onChange={value => updateSet('dailyLimit', value)} />
          {'maxCharacters' in set && (
            <NumberField
              label="Max characters sent to Jev"
              value={set.maxCharacters}
              onChange={value => updateSet('maxCharacters', value)}
            />
          )}
        </div>
        <p className="admin__muted">
          Every guard asks Jev’s latest model. A daily limit of <code>0</code> means no limit.
        </p>
      </details>

      <p className="admin__muted">
        The set version goes up on save when the {labels.versioned} change. Edits stay here until you save the guard
        below.
      </p>
    </>
  )
}

function UnsureField({ minConfidence, onChange }) {
  const isOn = minConfidence !== null

  return (
    <div className="card question-set__unsure">
      <label className="admin__switch">
        <input type="checkbox" checked={isOn} onChange={() => onChange(toggleMinConfidence(minConfidence))} />
        <span className="admin__switch-slider" aria-hidden="true" />
        <span className="admin__switch-label">
          Also warn when Jev isn’t sure
          <span className="admin__muted">
            Jev says how sure it is of every answer. Below this level the question warns, even on an answer marked All
            good.
          </span>
        </span>
      </label>
      {isOn && (
        <div className="question-set__level">
          <div className="question-set__level-head">
            <span>Warn if it’s less than</span>
            <strong>{toPercent(minConfidence)}% sure</strong>
          </div>
          <input
            className="question-set__range"
            type="range"
            min={LEVEL_MIN_PERCENT}
            max={PERCENT}
            step={LEVEL_STEP_PERCENT}
            aria-label="Not sure level"
            value={toPercent(minConfidence)}
            onChange={event => onChange(toFraction(event.target.value))}
          />
          <div className="question-set__level-scale">
            <span>Fewer warnings</span>
            <span>More careful</span>
          </div>
        </div>
      )}
    </div>
  )
}

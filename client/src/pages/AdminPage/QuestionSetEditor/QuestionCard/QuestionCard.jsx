import Icon from '../../../../common/Icon/Icon.jsx'
import { blankAnswer, removeAt, replaceAt } from '../question-set.js'
import './QuestionCard.css'

const MIN_ANSWERS = 2
const ICON_SIZE = 16

export default function QuestionCard({ number, question, onChange, onDelete }) {
  const canRemoveAnswer = question.answers.length > MIN_ANSWERS

  function handleTextChange(event) {
    onChange({ ...question, text: event.target.value })
  }

  function handleAnswerChange(index, patch) {
    onChange({ ...question, answers: replaceAt(question.answers, index, { ...question.answers[index], ...patch }) })
  }

  function handleAddAnswer() {
    onChange({ ...question, answers: [...question.answers, blankAnswer()] })
  }

  function handleRemoveAnswer(index) {
    onChange({ ...question, answers: removeAt(question.answers, index) })
  }

  return (
    <section className="card question-card" aria-label={`Question ${number}`}>
      <div className="question-card__head">
        <span className="question-card__number" aria-hidden="true">
          {number}
        </span>
        <input
          className="input question-card__text"
          aria-label={`Question ${number}`}
          placeholder="Ask something about the text"
          value={question.text}
          onChange={handleTextChange}
        />
        <button
          className="btn btn--secondary btn--sm"
          type="button"
          aria-label={`Delete question ${number}`}
          onClick={onDelete}
        >
          <Icon name="trash" size={ICON_SIZE} />
        </button>
      </div>

      <div className="question-card__answers">
        <div className="question-card__answers-head">
          <span>Possible answers</span>
          <span>If Jev answers this…</span>
        </div>
        {question.answers.map((answer, index) => (
          <AnswerRow
            key={index}
            number={index + 1}
            answer={answer}
            canRemove={canRemoveAnswer}
            onChange={patch => handleAnswerChange(index, patch)}
            onRemove={() => handleRemoveAnswer(index)}
          />
        ))}
        <div>
          <button className="btn btn--secondary btn--sm" type="button" onClick={handleAddAnswer}>
            <Icon name="plus" size={ICON_SIZE} />
            Add answer
          </button>
        </div>
      </div>
    </section>
  )
}

function AnswerRow({ number, answer, canRemove, onChange, onRemove }) {
  return (
    <div className="question-card__answer">
      <input
        className="input question-card__label"
        aria-label={`Answer ${number}`}
        placeholder="Answer"
        value={answer.label}
        onChange={event => onChange({ label: event.target.value })}
      />
      <div className="question-card__outcome" role="group" aria-label={`What answer ${number} means`}>
        <button
          className={`question-card__choice${answer.flag ? '' : ' question-card__choice--ok'}`}
          type="button"
          aria-pressed={!answer.flag}
          onClick={() => onChange({ flag: false })}
        >
          <Icon name="check" size={ICON_SIZE} />
          All good
        </button>
        <button
          className={`question-card__choice${answer.flag ? ' question-card__choice--warn' : ''}`}
          type="button"
          aria-pressed={answer.flag}
          onClick={() => onChange({ flag: true })}
        >
          <Icon name="alert" size={ICON_SIZE} />
          Warn
        </button>
      </div>
      {canRemove && (
        <button
          className="btn btn--secondary btn--sm"
          type="button"
          aria-label={`Remove answer ${number}`}
          onClick={onRemove}
        >
          <Icon name="close" size={ICON_SIZE} />
        </button>
      )}
    </div>
  )
}

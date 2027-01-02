import './AnswerMark.css'

export default function AnswerMark({ state }) {
  return <i className={`answer-mark answer-mark--${state}`} aria-hidden="true" />
}

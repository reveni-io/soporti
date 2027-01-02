import { answerModifier } from '../finding-text.js'
import './AnswerMark.css'

export default function AnswerMark({ state }) {
  return <i className={`answer-mark answer-mark--${answerModifier(state)}`} aria-hidden="true" />
}

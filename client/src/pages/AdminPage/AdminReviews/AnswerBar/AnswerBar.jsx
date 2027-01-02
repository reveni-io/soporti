import { answerModifier, answerParts } from '../finding-text.js'
import './AnswerBar.css'

export default function AnswerBar({ byAnswer }) {
  const parts = answerParts(byAnswer)
  const label = parts.map(part => part.text).join(', ')

  return (
    <span className="answer-bar" role="img" aria-label={label} title={label}>
      {parts.map(part => (
        <span
          key={part.state}
          className={`answer-bar__part answer-bar__part--${answerModifier(part.state)}`}
          style={{ flexGrow: part.count }}
        />
      ))}
    </span>
  )
}

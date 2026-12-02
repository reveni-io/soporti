import { describeSchedule } from '../../describe-schedule.js'
import { SCHEDULE_EXAMPLES } from '../schedule-examples.js'
import './ScheduleExamples.css'

function pressedState(selectedQuestion, example) {
  if (selectedQuestion === undefined) return undefined

  return selectedQuestion === example.question
}

export default function ScheduleExamples({ onPick, selectedQuestion }) {
  return (
    <ul className="schedule-examples">
      {SCHEDULE_EXAMPLES.map(example => (
        <li key={example.id}>
          <button
            type="button"
            className="schedule-examples__item"
            aria-pressed={pressedState(selectedQuestion, example)}
            onClick={() => onPick(example)}
          >
            <span className="schedule-examples__cadence">{describeSchedule(example)}</span>
            <span className="schedule-examples__title">{example.title}</span>
            <span className="schedule-examples__summary">{example.summary}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

import Icon from '../../../../common/Icon/Icon.jsx'
import ScheduleExamples from '../ScheduleExamples/ScheduleExamples.jsx'
import { STATUS_FAILING, scheduleStatus } from '../schedule-status.js'
import './SchedulesIntro.css'

const INTRO_ICON_SIZE = 40
const BUTTON_ICON_SIZE = 16

function failingNote(schedules) {
  const failing = schedules.filter(schedule => scheduleStatus(schedule) === STATUS_FAILING).length
  if (failing === 0) return ''

  return failing === 1 ? ' One of them needs a look.' : ` ${failing} of them need a look.`
}

export default function SchedulesIntro({ schedules, loading, error, onCreate, onPickExample }) {
  if (loading) return <section className="schedules-intro" />
  if (schedules.length === 0 && error) return <section className="schedules-intro" />
  if (schedules.length === 0) return <SchedulesExplainer onCreate={onCreate} onPickExample={onPickExample} />

  return (
    <section className="schedules-intro">
      <Icon name="clock" size={INTRO_ICON_SIZE} className="schedules-intro__icon" />
      <h2 className="schedules-intro__title">Pick a scheduled query</h2>
      <p className="schedules-intro__text">
        Choose one from the list to edit it, pause it or run it now.{failingNote(schedules)}
      </p>
      <button type="button" className="btn btn--secondary" onClick={onCreate}>
        <Icon name="plus" size={BUTTON_ICON_SIZE} />
        New scheduled query
      </button>
    </section>
  )
}

function SchedulesExplainer({ onCreate, onPickExample }) {
  return (
    <section className="schedules-intro schedules-intro--empty">
      <Icon name="clock" size={INTRO_ICON_SIZE} className="schedules-intro__icon" />
      <h2 className="schedules-intro__title schedules-intro__title--large">Questions that ask themselves</h2>
      <p className="schedules-intro__text">
        Save a question once and Soporti answers it on its own, from every 15 minutes to once a month. Each answer
        arrives as a conversation in your sidebar, so you can keep digging right there.
      </p>
      <button type="button" className="btn btn--primary" onClick={onCreate}>
        <Icon name="plus" size={BUTTON_ICON_SIZE} />
        New scheduled query
      </button>
      <p className="schedules-intro__examples-label">Or start from one of these</p>
      <ScheduleExamples onPick={onPickExample} />
    </section>
  )
}

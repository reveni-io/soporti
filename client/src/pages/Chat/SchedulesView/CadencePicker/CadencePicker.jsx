import Icon from '../../../../common/Icon/Icon.jsx'
import {
  SCHEDULE_FREQUENCY_OPTIONS,
  SCHEDULE_HOURLY,
  SCHEDULE_INTERVAL_MINUTES,
  SCHEDULE_MONTHLY,
  SCHEDULE_MONTH_DAY_MAX,
  SCHEDULE_ONCE,
  SCHEDULE_WEEKLY,
  WEEKDAY_LABELS,
} from '../../../../constants.js'
import { describeSchedule, formatClock } from '../../describe-schedule.js'
import { timezoneCity, upcomingRuns } from '../run-times.js'
import SegmentedControl from '../../../../common/SegmentedControl/SegmentedControl.jsx'
import './CadencePicker.css'

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]
const WEEKDAY_OPTIONS = WEEK_ORDER.map(day => ({ value: day, label: WEEKDAY_LABELS[day].slice(0, 3) }))
const MONTH_DAYS = Array.from({ length: SCHEDULE_MONTH_DAY_MAX }, (_, index) => index + 1)
const TIME_RE = /^(\d{2}):(\d{2})$/
const SUMMARY_ICON_SIZE = 18
const ALL_TIMEZONES = Intl.supportedValuesOf('timeZone')

function timezoneOptions(current) {
  return ALL_TIMEZONES.includes(current) ? ALL_TIMEZONES : [current, ...ALL_TIMEZONES]
}

function minutesWithin(interval) {
  return Array.from({ length: interval }, (_, minute) => minute)
}

export default function CadencePicker({ draft, frequencies = SCHEDULE_FREQUENCY_OPTIONS, onChange }) {
  const runs = upcomingRuns(draft)
  const interval = SCHEDULE_INTERVAL_MINUTES[draft.frequency]

  function handleTimeChange(event) {
    const match = TIME_RE.exec(event.target.value)
    if (!match) return

    onChange({ hour: Number(match[1]), minute: Number(match[2]) })
  }

  return (
    <div className="cadence">
      <SegmentedControl
        label="Repeat"
        options={frequencies}
        value={draft.frequency}
        onChange={frequency => onChange({ frequency })}
      />

      {draft.frequency === SCHEDULE_WEEKLY && (
        <SegmentedControl
          label="Day of the week"
          options={WEEKDAY_OPTIONS}
          value={draft.weekday}
          onChange={weekday => onChange({ weekday })}
        />
      )}

      <div className="cadence__fields">
        {draft.frequency === SCHEDULE_ONCE && (
          <label className="cadence__field">
            On
            <input
              type="date"
              className="input cadence__time cadence__mono"
              value={draft.runDate}
              onChange={event => onChange({ runDate: event.target.value })}
            />
          </label>
        )}

        {draft.frequency === SCHEDULE_MONTHLY && (
          <label className="cadence__field">
            On day
            <select
              className="input input--select cadence__select"
              value={draft.monthDay}
              onChange={event => onChange({ monthDay: Number(event.target.value) })}
            >
              {MONTH_DAYS.map(day => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </label>
        )}

        {interval && (
          <label className="cadence__field">
            {draft.frequency === SCHEDULE_HOURLY ? 'At minute' : 'Starting at'}
            <select
              className="input input--select cadence__select cadence__mono"
              value={draft.minute % interval}
              onChange={event => onChange({ minute: Number(event.target.value) })}
            >
              {minutesWithin(interval).map(minute => (
                <option key={minute} value={minute}>
                  :{String(minute).padStart(2, '0')}
                </option>
              ))}
            </select>
          </label>
        )}

        {!interval && (
          <label className="cadence__field">
            At
            <input
              type="time"
              className="input cadence__time cadence__mono"
              value={formatClock(draft.hour, draft.minute)}
              onChange={handleTimeChange}
            />
          </label>
        )}

        <label className="cadence__field cadence__field--timezone">
          <Icon name="globe" size={14} />
          <select
            className="input input--select cadence__select"
            aria-label="Time zone"
            value={draft.timezone}
            onChange={event => onChange({ timezone: event.target.value })}
          >
            {timezoneOptions(draft.timezone).map(timezone => (
              <option key={timezone} value={timezone}>
                {timezone}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="cadence__summary">
        <Icon name="calendar" size={SUMMARY_ICON_SIZE} className="cadence__summary-icon" />
        <div className="cadence__summary-body">
          <p className="cadence__sentence">
            {describeSchedule(draft)}, {timezoneCity(draft.timezone)} time.
          </p>
          <div className="cadence__runs" aria-label="Next runs">
            <span className="cadence__runs-label">Next runs</span>
            {runs.map(run => (
              <span key={run} className="cadence__run">
                {run}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

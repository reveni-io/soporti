import { NavLink } from 'react-router-dom'
import Icon from '../../../../common/Icon/Icon.jsx'
import SharedElement from '../../../../common/SharedElement/SharedElement.jsx'
import { formatNextRunShort } from '../run-times.js'
import { scheduleName } from '../schedule-draft.js'
import {
  STATUS_ACTIVE,
  STATUS_FAILING,
  STATUS_PAUSED,
  describeRow,
  scheduleStatus,
  sharedWithLabel,
} from '../schedule-status.js'
import './ScheduleItems.css'

const TILE_ICON_SIZE = 16
const SHARED_ICON_SIZE = 12
const STATUS_ICONS = {
  [STATUS_ACTIVE]: 'clock',
  [STATUS_PAUSED]: 'pause',
  [STATUS_FAILING]: 'alert',
}

function rowClassName({ isActive }) {
  return isActive ? 'schedule-items__row schedule-items__row--active' : 'schedule-items__row'
}

export default function ScheduleItems({ schedules, unsavedIds, pathFor, selectionName }) {
  return (
    <ul className="schedule-items__items">
      {schedules.map(schedule => (
        <li key={schedule.id}>
          <NavLink className={rowClassName} to={pathFor(schedule)}>
            {({ isActive }) => (
              <ScheduleRow
                schedule={schedule}
                isActive={isActive}
                isUnsaved={unsavedIds.includes(String(schedule.id))}
                selectionName={selectionName}
              />
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

function StatusTile({ status }) {
  const icon = STATUS_ICONS[status]

  return (
    <span className={`schedule-items__tile schedule-items__tile--${status}`} aria-hidden="true">
      {icon ? <Icon name={icon} size={TILE_ICON_SIZE} /> : <span className="schedule-items__spinner" />}
    </span>
  )
}

function ScheduleRow({ schedule, isActive, isUnsaved, selectionName }) {
  const status = scheduleStatus(schedule)
  const showsNextRun = status === STATUS_ACTIVE || status === STATUS_FAILING

  return (
    <>
      {isActive && (
        <SharedElement name={selectionName}>
          <span className="schedule-items__selection" aria-hidden="true" />
        </SharedElement>
      )}
      <StatusTile status={status} />
      <span className="schedule-items__text">
        <span className="schedule-items__name">{scheduleName(schedule)}</span>
        <span className={`schedule-items__sub schedule-items__sub--${status}`}>{describeRow(schedule)}</span>
        {!schedule.isOwner && schedule.ownerName && (
          <span className="schedule-items__owner">by {schedule.ownerName}</span>
        )}
      </span>
      <span className="schedule-items__meta">
        {isUnsaved && <span className="schedule-items__unsaved" role="img" aria-label="Unsaved changes" />}
        {schedule.isOwner && schedule.sharedCount > 0 && (
          <span className="schedule-items__shared" role="img" aria-label={sharedWithLabel(schedule.sharedCount)}>
            <Icon name="users" size={SHARED_ICON_SIZE} />
          </span>
        )}
        {showsNextRun && (
          <span className="schedule-items__when">
            {formatNextRunShort(schedule.nextRunAt, { timezone: schedule.timezone })}
          </span>
        )}
      </span>
    </>
  )
}

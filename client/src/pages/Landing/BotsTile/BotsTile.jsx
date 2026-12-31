import BotAvatar from '../../../common/BotAvatar/BotAvatar.jsx'
import Icon from '../../../common/Icon/Icon.jsx'
import { frameLoop } from '../frameLoop.js'
import { usePlayOnView } from '../hooks/usePlayOnView/usePlayOnView.js'
import './BotsTile.css'

const STAGE_ASKED = 0
const STAGE_SCHEDULED = 1
const STAGE_RUNNING = 2
const STAGE_REPORTED = 3
const STAGE_HANDED_OFF = 4
const VIEW_THRESHOLD = 0.4

const TRIAGE = {
  name: 'Ticket Triage',
  description: 'Watches the new Zendesk tickets',
  seed: 'ticket-triage',
  avatarStyle: { shape: 'cloud', color: 'teal', mood: 'happy' },
}
const PAYMENTS = {
  name: 'Payments',
  description: 'Looks into failed payments',
  seed: 'payments-desk',
  avatarStyle: { shape: 'flower', color: 'tangerine', eyes: 'big' },
}
const OTHER_BOTS = [
  { seed: 'release-notes', avatarStyle: { shape: 'bunny', color: 'cobalt', finish: 'pearl' } },
  { seed: 'merchant-pulse', avatarStyle: { shape: 'cat', color: 'lime', mood: 'sleeping' } },
]
const REQUEST = 'Every weekday at 17:00, tell me which new tickets are urgent'
const ROUTINE = { title: 'Daily ticket sweep', schedule: 'Weekdays · 17:00' }
const REPORT = {
  summary: '2 urgent out of 14 new tickets',
  detail: '#4821 · refunds fail since 15:10',
  skill: 'Followed your urgent-tickets skill',
  remembered: 'Skipped #4790, as you asked',
  handedOff: 'Sent #4821 to',
}
const HANDOFF = {
  request: 'Why do refunds fail since 15:10? See #4821',
  answer: 'The 15:10 deploy broke the refund retries. Rolled back.',
}
const LAUNCHED = { title: 'Refund retries', report: 'Retried the 3 failed refunds, all went out.' }

const LIST_AVATAR_SIZE = 30
const ICON_SIZE = 12

const playRoutine = frameLoop([
  { frame: STAGE_ASKED, ms: 1600 },
  { frame: STAGE_SCHEDULED, ms: 2200 },
  { frame: STAGE_RUNNING, ms: 2400 },
  { frame: STAGE_REPORTED, ms: 3000 },
  { frame: STAGE_HANDED_OFF, ms: 4200 },
])

export default function BotsTile() {
  const { ref, frame: stage } = usePlayOnView({
    play: playRoutine,
    initialFrame: STAGE_ASKED,
    finalFrame: STAGE_REPORTED,
    threshold: VIEW_THRESHOLD,
  })
  const isHandedOff = stage === STAGE_HANDED_OFF
  const openBot = isHandedOff ? PAYMENTS : TRIAGE

  return (
    <div className="lp-bots-tile" ref={ref} aria-hidden="true">
      <ul className="lp-bots-tile__list">
        <BotItem bot={TRIAGE} isActive={!isHandedOff} isThinking={stage === STAGE_RUNNING} />
        <BotItem bot={PAYMENTS} isActive={isHandedOff} unreadCount={stage === STAGE_REPORTED ? 1 : 0} />
        {OTHER_BOTS.map(bot => (
          <BotItem key={bot.seed} bot={bot} />
        ))}
      </ul>

      <div className="lp-bots-tile__chat">
        <div className="lp-bots-tile__header">
          <div className="lp-bots-tile__titles">
            <span className="lp-bots-tile__name">{openBot.name}</span>
            <span className="lp-bots-tile__description">{openBot.description}</span>
          </div>
          <span className="lp-bots-tile__routines-pill">
            <Icon name="clock" size={ICON_SIZE} />
            Routines
          </span>
        </div>

        {isHandedOff ? <HandoffFeed /> : <RoutineFeed stage={stage} />}
      </div>
    </div>
  )
}

function BotItem({ bot, isActive = false, isThinking = false, unreadCount = 0 }) {
  return (
    <li className={`lp-bots-tile__item${isActive ? ' lp-bots-tile__item--active' : ''}`}>
      <BotAvatar seed={bot.seed} avatarStyle={bot.avatarStyle} size={LIST_AVATAR_SIZE} isThinking={isThinking} />
      {unreadCount > 0 && <span className="lp-bots-tile__badge">{unreadCount}</span>}
    </li>
  )
}

function RoutineFeed({ stage }) {
  const isRunning = stage === STAGE_RUNNING

  return (
    <div className="lp-bots-tile__feed">
      <p className="lp-bots-tile__request">{REQUEST}</p>
      {stage >= STAGE_SCHEDULED && (
        <div className="lp-bots-tile__card lp-bots-tile__routine">
          <Icon name="clock" size={ICON_SIZE} />
          <span className="lp-bots-tile__routine-title">{ROUTINE.title}</span>
          <span className="lp-bots-tile__routine-edit">
            <Icon name="edit" size={ICON_SIZE} />
            Edit
          </span>
          <span className="lp-bots-tile__routine-when">
            {isRunning && <span className="lp-spinner" />}
            {isRunning ? 'Running now' : ROUTINE.schedule}
          </span>
        </div>
      )}
      {stage === STAGE_REPORTED && (
        <div className="lp-bots-tile__card lp-bots-tile__report">
          <span className="lp-bots-tile__unread" />
          <strong>{REPORT.summary}</strong>
          <span className="lp-bots-tile__detail">{REPORT.detail}</span>
          <span className="lp-bots-tile__memory">
            <Icon name="zap" size={ICON_SIZE} />
            {REPORT.skill}
          </span>
          <span className="lp-bots-tile__memory">
            <Icon name="bookmark" size={ICON_SIZE} />
            {REPORT.remembered}
          </span>
          <span className="lp-bots-tile__memory">
            <Icon name="arrow-right" size={ICON_SIZE} />
            <span>
              {REPORT.handedOff} <span className="lp-bots-tile__mention">@{PAYMENTS.name}</span>
            </span>
          </span>
        </div>
      )}
    </div>
  )
}

function HandoffFeed() {
  return (
    <div className="lp-bots-tile__feed">
      <div className="lp-bots-tile__card lp-bots-tile__handoff">
        <span className="lp-bots-tile__request-from">
          <Icon name="bot" size={ICON_SIZE} />
          Request from {TRIAGE.name}
        </span>
        <span className="lp-bots-tile__quote">{HANDOFF.request}</span>
        <span>{HANDOFF.answer}</span>
      </div>
      <div className="lp-bots-tile__card lp-bots-tile__handoff">
        <span className="lp-bots-tile__request-from">
          <Icon name="clock" size={ICON_SIZE} />
          Routine · {LAUNCHED.title} · started by {TRIAGE.name}
        </span>
        <span>{LAUNCHED.report}</span>
      </div>
    </div>
  )
}

import Icon from '../../../common/Icon/Icon.jsx'
import IntegrationIcon from '../../../common/IntegrationIcon/IntegrationIcon.jsx'
import AutoApproveDemo from '../AutoApproveDemo/AutoApproveDemo.jsx'
import LegalRepliesDemo from '../LegalRepliesDemo/LegalRepliesDemo.jsx'
import PrReviewDemo from '../PrReviewDemo/PrReviewDemo.jsx'
import ScheduleDemo from '../ScheduleDemo/ScheduleDemo.jsx'
import Section from '../Section/Section.jsx'
import SectionHeading from '../SectionHeading/SectionHeading.jsx'
import SlackThreadDemo from '../SlackThreadDemo/SlackThreadDemo.jsx'
import { SECTION_IDS } from '../constants.js'
import { useAutoCycle } from '../hooks/useAutoCycle/useAutoCycle.js'
import { staggerStyle } from '../stagger.js'
import './AutomationsSection.css'

const CYCLE_MS = 10000
const ICON_SIZE = 18
const PANEL_ID = 'lp-automations-panel'

const AUTOMATIONS = [
  {
    id: 'reviews',
    icon: <IntegrationIcon id="github" size={ICON_SIZE} />,
    title: 'Reviews every pull request',
    text: 'Request a review, add a label or comment “@soporti review”. While agents look for bugs and security issues, a separate agent checks each file against its AGENTS.md, REVIEW.md and linked guides. Three verifiers vote on every finding and its severity before it is posted, the walkthrough sums up what each test checks and which changes no test covers and proposes how to split a pull request too big to review at once, and Soporti can suggest a reviewer when REVIEW.md asks for one. Mention it on the pull request to ask whether it delivers its story or follows REVIEW.md: it answers with the same diff, standards and stories the review read.',
    Demo: PrReviewDemo,
  },
  {
    id: 'approve',
    icon: <Icon name="check" size={ICON_SIZE} />,
    title: 'Approves the safe pull requests',
    text: 'Name guards in a repo’s REVIEW.md and every pull request goes through them: Soporti approves the safe ones only when the guards raise no warning.',
    Demo: AutoApproveDemo,
  },
  {
    id: 'slack',
    icon: <IntegrationIcon id="slack" size={ICON_SIZE} />,
    title: 'Answers in Slack threads',
    text: 'Mention it in any channel and the reply is a live card: every source it opens shows up as a step, and the answer writes itself in underneath.',
    Demo: SlackThreadDemo,
  },
  {
    id: 'schedule',
    icon: <Icon name="clock" size={ICON_SIZE} />,
    title: 'Runs on a schedule',
    text: 'Save a question with a cadence, from hourly to every weekday or monthly, in your own time zone. Name it, pause it or run it now from its own page, see every past answer, and get told why when a run fails. Each run lands as a conversation you can continue, or as a post in the channel you named. Share one with the people you pick so it keeps working while you are away.',
    Demo: ScheduleDemo,
  },
  {
    id: 'legal',
    icon: <Icon name="shield" size={ICON_SIZE} />,
    title: 'Drafts replies, checked by a guard',
    text: 'Ask for replies to the customer tickets in Zendesk and HubSpot, in the chat or in a scheduled query, and name the guards to pass them through. Each case shows what needs a second look; change the draft or send it by asking Soporti in the chat, and nothing goes out until you say so.',
    Demo: LegalRepliesDemo,
  },
]

export default function AutomationsSection() {
  const cycle = useAutoCycle({ count: AUTOMATIONS.length, intervalMs: CYCLE_MS })
  const { id, Demo } = AUTOMATIONS[cycle.active]

  return (
    <Section id={SECTION_IDS.AUTOMATIONS}>
      <SectionHeading
        eyebrow="Beyond the chat"
        title={
          <>
            It keeps working <em>when nobody is asking</em>.
          </>
        }
        lead="The same brain that answers in the chat reviews your pull requests and approves the safe ones, replies in Slack threads, runs your questions on a schedule and drafts customer replies your guards check."
      />

      <div className="lp-automations lp-rise" style={staggerStyle(3)} ref={cycle.ref} {...cycle.hoverProps}>
        <div className="lp-automations__list" role="tablist" aria-label="Automations" aria-orientation="vertical">
          {AUTOMATIONS.map((automation, index) => (
            <AutomationTab
              key={automation.id}
              automation={automation}
              isActive={index === cycle.active}
              progressKey={cycle.progressKey}
              onSelect={() => cycle.select(index)}
            />
          ))}
        </div>

        <div
          key={id}
          className="lp-automations__stage"
          role="tabpanel"
          id={PANEL_ID}
          aria-labelledby={`lp-automations-tab-${id}`}
        >
          <Demo />
        </div>
      </div>
    </Section>
  )
}

function AutomationTab({ automation, isActive, progressKey, onSelect }) {
  return (
    <button
      type="button"
      role="tab"
      id={`lp-automations-tab-${automation.id}`}
      className={`lp-automations__tab lp-focusable${isActive ? ' lp-automations__tab--active' : ''}`}
      aria-selected={isActive}
      aria-controls={PANEL_ID}
      onClick={onSelect}
    >
      <span className="lp-automations__icon">{automation.icon}</span>
      <span className="lp-automations__copy">
        <span className="lp-automations__title">{automation.title}</span>
        <span className="lp-automations__text">
          <span>{automation.text}</span>
        </span>
      </span>
      {isActive && progressKey && (
        <span key={progressKey} className="lp-progress-bar" style={{ animationDuration: `${CYCLE_MS}ms` }} />
      )}
    </button>
  )
}

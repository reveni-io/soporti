import Icon from '../../../common/Icon/Icon.jsx'
import PreviewWindow from '../PreviewWindow/PreviewWindow.jsx'
import Section from '../Section/Section.jsx'
import SectionHeading from '../SectionHeading/SectionHeading.jsx'
import { SECTION_IDS } from '../constants.js'
import { staggerStyle } from '../stagger.js'
import './FlowsSection.css'

const ICON_SIZE = 18
const BLOCK_ICON_SIZE = 16
const FIRST_POINT_INDEX = 3

const POINTS = [
  {
    icon: 'subagents',
    title: 'Blocks you draw',
    text: 'Start with the new tickets of a Zendesk view, the Gmail emails that match a search or a time of day. Add agents that read your sources, ask one of your bots, an If that picks a line, a guard that checks a text before it goes on, and blocks that post in the Slack channels of your own company, leave a note in the ticket, file a Shortcut story, answer the email or label it for the flow that answers it. Lines can run side by side, or go back a few times until a reviewer agrees. Drop a line anywhere to pick what comes next, start from a template that already works or one your team shared, import one as JSON, and undo your last changes to the drawing.',
  },
  {
    icon: 'check',
    title: 'A person says yes',
    text: 'Ask someone for a yes or ask them a question. The flow waits, even for days, while the blocks that do not need the answer keep going. It tells them in Slack, with Yes and No right there when the whole text fits, and on their devices, and goes on with their answer, also after a restart. Not happy with what the agent right before it wrote? Send it back with a note. Or just wait a day and go on.',
  },
  {
    icon: 'clock',
    title: 'Every run, step by step',
    text: 'Test it on a sample ticket first: it sends nothing and you answer its pauses right there. Then run it by hand or turn it on, and stop a run that should not go on. Each run shows on the drawing where it waits, stopped or failed, what every block got, read and gave, goes on from the block that failed once you fix it, and the list tells you which flow last failed.',
  },
]

const BLOCKS = [
  { icon: 'headset', title: 'New tickets', detail: 'Zendesk, Support inbox' },
  { icon: 'bot', title: 'Triage', detail: 'Gives urgency and summary' },
  { icon: 'help-circle', title: 'Is it urgent?', detail: '@triage.urgency is high' },
  { icon: 'compose', title: 'Tell the team', detail: '#support-urgent' },
]

export default function FlowsSection() {
  return (
    <Section id={SECTION_IDS.FLOWS}>
      <div className="lp-flows">
        <div className="lp-flows__copy">
          <SectionHeading
            eyebrow="Flows"
            title={
              <>
                Draw the steps, and it <em>follows them</em> every time.
              </>
            }
            lead="A flow is a chain of blocks with no code: who looks at what, what is decided and where the result goes."
          />
          <dl className="lp-flows__points">
            {POINTS.map((point, index) => (
              <div key={point.title} className="lp-rise" style={staggerStyle(FIRST_POINT_INDEX + index)}>
                <dt className="lp-flows__term">
                  <span className="lp-icon-tile">
                    <Icon name={point.icon} size={ICON_SIZE} />
                  </span>
                  {point.title}
                </dt>
                <dd className="lp-flows__text">{point.text}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="lp-rise" style={staggerStyle(2)} aria-hidden="true">
          <PreviewWindow title="Urgent tickets to Slack" badge="On">
            <ol className="lp-flows__blocks">
              {BLOCKS.map(block => (
                <li key={block.title} className="lp-flows__block">
                  <Icon name={block.icon} size={BLOCK_ICON_SIZE} />
                  <span className="lp-flows__name">{block.title}</span>
                  <span className="lp-flows__detail">{block.detail}</span>
                </li>
              ))}
            </ol>
            <p className="lp-flows__waiting">Waiting for you: “Send this reply?” Yes or No</p>
          </PreviewWindow>
        </div>
      </div>
    </Section>
  )
}

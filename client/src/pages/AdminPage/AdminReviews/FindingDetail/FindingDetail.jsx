import Icon from '../../../../common/Icon/Icon.jsx'
import MarkdownContent from '../../../../common/Message/MarkdownContent/MarkdownContent.jsx'
import {
  describeCheckItem,
  describeChecksTitle,
  describeSilentThread,
  orderConversation,
  suggestedLines,
} from '../finding-text.js'
import { shortSha, threadUrl } from '../review-text.js'
import { formatDayAndClock } from '../review-time.js'
import './FindingDetail.css'

const CHECK_ICON_SIZE = 14
const SOPORTI_NAME = 'Soporti'

export default function FindingDetail({ id, finding, pullRequest, now }) {
  return (
    <div id={id} className="finding-detail">
      {finding.body && (
        <div className="finding-detail__text">
          <MarkdownContent content={finding.body} />
        </div>
      )}
      {finding.suggestion && <SuggestedChange suggestion={finding.suggestion} />}
      {finding.checks.length > 0 && <Checks checks={finding.checks} />}
      <Conversation finding={finding} now={now} />
      {finding.githubCommentId && (
        <a
          className="btn btn--secondary btn--sm finding-detail__thread"
          href={threadUrl(pullRequest, finding.githubCommentId)}
          target="_blank"
          rel="noreferrer"
        >
          Open the thread on GitHub
        </a>
      )}
    </div>
  )
}

function SuggestedChange({ suggestion }) {
  return (
    <section className="finding-detail__section">
      <h4 className="finding-detail__title">Suggested change</h4>
      <p className="finding-detail__hint">The lines it proposes to write:</p>
      <pre className="finding-detail__code">
        <code className="finding-detail__lines">
          {suggestedLines(suggestion).map((line, index) => (
            <span key={index} className="finding-detail__added">
              {`+ ${line}`}
            </span>
          ))}
        </code>
      </pre>
    </section>
  )
}

function Checks({ checks }) {
  return (
    <section className="finding-detail__section">
      <h4 className="finding-detail__title">{describeChecksTitle(checks)}</h4>
      <ul className="finding-detail__checks">
        {checks.map((check, index) => (
          <CheckItem key={index} item={describeCheckItem(check)} />
        ))}
      </ul>
    </section>
  )
}

function CheckItem({ item }) {
  return (
    <li className="finding-detail__check">
      <Icon name="check" size={CHECK_ICON_SIZE} className="finding-detail__check-icon" />
      <span>
        {item.focus && <strong>{item.focus} </strong>}
        {item.evidence}
        {item.outcome && <span className="finding-detail__muted"> {item.outcome}</span>}
      </span>
    </li>
  )
}

function Conversation({ finding, now }) {
  const silence = describeSilentThread(finding)

  return (
    <section className="finding-detail__section">
      <h4 className="finding-detail__title">Conversation</h4>
      {silence && <p className="finding-detail__muted">{silence}</p>}
      {orderConversation(finding).map(talk => (
        <ConversationTalk key={talk.key} talk={talk} now={now} />
      ))}
    </section>
  )
}

function ConversationTalk({ talk, now }) {
  const when = formatDayAndClock(talk.at, now)

  if (talk.sha) {
    return (
      <Talk author={SOPORTI_NAME} when={when}>
        <p>Addressed in commit {shortSha(talk.sha)}. Thread closed.</p>
      </Talk>
    )
  }

  return (
    <Talk author={talk.author} when={when}>
      <MarkdownContent content={talk.body} />
    </Talk>
  )
}

function Talk({ author, when, children }) {
  return (
    <div className="finding-detail__talk">
      <span className="finding-detail__avatar" aria-hidden="true">
        {author.charAt(0).toUpperCase()}
      </span>
      <div className="finding-detail__said">
        <p className="finding-detail__who">
          <strong>{author}</strong> <span className="finding-detail__muted">{when}</span>
        </p>
        <div className="finding-detail__words">{children}</div>
      </div>
    </div>
  )
}

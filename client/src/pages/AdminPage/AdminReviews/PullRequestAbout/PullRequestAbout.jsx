import { useId } from 'react'
import { describeAbout } from '../pull-request-text.js'
import './PullRequestAbout.css'

export default function PullRequestAbout({ pullRequest }) {
  const titleId = useId()
  const about = describeAbout(pullRequest)

  if (!about) return null

  return (
    <section className="card pull-request-about" aria-labelledby={titleId}>
      <h2 id={titleId} className="pull-request-about__title">
        What it changes
      </h2>
      {about.summary && <p className="pull-request-about__summary">{about.summary}</p>}
      {about.facts.length > 0 && (
        <dl className="pull-request-about__facts">
          {about.facts.map(fact => (
            <div key={fact.label} className="pull-request-about__fact">
              <dt>{fact.label}</dt>
              <dd className={fact.isMono ? 'pull-request-about__mono' : undefined}>{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}

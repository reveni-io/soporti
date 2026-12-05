import { Link } from 'react-router-dom'
import ProgressBar from '../../../../common/ProgressBar/ProgressBar.jsx'
import { ROUTES } from '../../../../router/constants.js'
import { summarizeIntegrations } from '../../integration-catalog.js'
import { sectionHref } from '../../section-href.js'
import './SetupHealth.css'

const MAX_LISTED = 4
const FULL_PERCENT = 100

export default function SetupHealth({ setupStatus }) {
  const summary = summarizeIntegrations(setupStatus)

  if (!summary) return null

  return (
    <section className="card admin-stats__panel setup-health">
      <div className="setup-health__head">
        <h2 className="admin-stats__panel-title">Setup</h2>
        <span className="setup-health__count">{`${summary.configured} of ${summary.total} integrations`}</span>
      </div>
      <ProgressBar
        value={Math.round((summary.configured / summary.total) * FULL_PERCENT)}
        label="Integrations configured"
      />
      {setupStatus.llm === false && (
        <p className="alert alert--warning">
          No model is configured, so the assistant cannot answer.{' '}
          <Link className="admin__link" to={ROUTES.ADMIN_LLM}>
            Set up the LLM
          </Link>
        </p>
      )}
      <MissingIntegrations missing={summary.missing} />
      <Link className="setup-health__all" to={ROUTES.ADMIN_INTEGRATIONS}>
        See all integrations
      </Link>
    </section>
  )
}

function MissingIntegrations({ missing }) {
  if (missing.length === 0) return <p className="admin__muted">Every integration is configured.</p>

  const hidden = missing.length - MAX_LISTED

  return (
    <ul className="setup-health__list">
      {missing.slice(0, MAX_LISTED).map(integration => (
        <li key={integration.path} className="setup-health__item">
          <span className="setup-health__dot" aria-hidden="true" />
          <span className="setup-health__name">{integration.label}</span>
          <Link to={sectionHref(integration)} aria-label={`Set up ${integration.label}`}>
            Set up
          </Link>
        </li>
      ))}
      {hidden > 0 && <li className="setup-health__more">{`and ${hidden} more not configured`}</li>}
    </ul>
  )
}

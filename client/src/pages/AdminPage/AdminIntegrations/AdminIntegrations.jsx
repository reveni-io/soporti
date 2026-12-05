import { useState } from 'react'
import { Link } from 'react-router-dom'
import AdminNavIcon from '../AdminNavIcon/AdminNavIcon.jsx'
import SetupBadge from '../SetupBadge/SetupBadge.jsx'
import { INTEGRATION_CATALOG } from '../integration-catalog.js'
import { sectionHref } from '../section-href.js'
import './AdminIntegrations.css'

const LOGO_SIZE = 22
const FILTER_ALL = 'all'

const FILTERS = [
  { id: FILTER_ALL, label: 'All', matches: () => true },
  { id: 'configured', label: 'Configured', matches: configured => configured },
  { id: 'unconfigured', label: 'Not configured', matches: configured => !configured },
]

export default function AdminIntegrations({ setupStatus }) {
  const [filterId, setFilterId] = useState(FILTER_ALL)
  const filter = FILTERS.find(candidate => candidate.id === filterId)
  const visible = INTEGRATION_CATALOG.filter(integration => {
    if (!setupStatus) return true
    return filter.matches(Boolean(setupStatus[integration.path]))
  })

  return (
    <div className="admin-integrations">
      {setupStatus && (
        <div className="admin-integrations__filters" role="group" aria-label="Filter integrations">
          {FILTERS.map(candidate => (
            <button
              key={candidate.id}
              type="button"
              className="admin-integrations__filter"
              aria-pressed={candidate.id === filterId}
              onClick={() => setFilterId(candidate.id)}
            >
              {candidate.label}
              <span className="admin-integrations__filter-count">{countMatches(candidate, setupStatus)}</span>
            </button>
          ))}
        </div>
      )}

      <IntegrationGrid integrations={visible} setupStatus={setupStatus} />
    </div>
  )
}

function countMatches(filter, setupStatus) {
  return INTEGRATION_CATALOG.filter(integration => filter.matches(Boolean(setupStatus[integration.path]))).length
}

function IntegrationGrid({ integrations, setupStatus }) {
  if (integrations.length === 0) return <p className="admin__muted">No integrations match this filter.</p>

  return (
    <ul className="admin-integrations__grid">
      {integrations.map(integration => (
        <IntegrationCard
          key={integration.path}
          integration={integration}
          configured={setupStatus ? Boolean(setupStatus[integration.path]) : undefined}
        />
      ))}
    </ul>
  )
}

function IntegrationCard({ integration, configured }) {
  const action = configured === false ? 'Set up' : 'Manage'

  return (
    <li className="card admin-integrations__card">
      <div className="admin-integrations__identity">
        <span className="admin-integrations__logo" aria-hidden="true">
          <AdminNavIcon id={integration.icon} size={LOGO_SIZE} />
        </span>
        <span className="admin-integrations__names">
          <h2 className="admin-integrations__name">{integration.label}</h2>
          <span className="admin-integrations__category">{integration.category}</span>
        </span>
      </div>
      <p className="admin-integrations__description">{integration.description}</p>
      <div className="admin-integrations__footer">
        {configured !== undefined && <SetupBadge configured={configured} />}
        <Link
          to={sectionHref(integration)}
          className={`btn btn--sm ${configured === false ? 'btn--primary' : 'btn--secondary'} admin-integrations__action`}
          aria-label={`${action} ${integration.label}`}
        >
          {action}
        </Link>
      </div>
    </li>
  )
}

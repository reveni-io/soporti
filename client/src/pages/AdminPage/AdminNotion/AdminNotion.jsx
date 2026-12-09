import { getNotionConfig, saveNotionToken } from '../../../services/services.js'
import { useAuthedConfig } from '../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { formatDateTime } from '../dates.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import AdminSectionStatus from '../AdminSectionStatus/AdminSectionStatus.jsx'
import SecretField from '../SecretField/SecretField.jsx'
import StatusRow from '../StatusRow/StatusRow.jsx'

export default function AdminNotion({ token, onLogout }) {
  const { config, error, patchConfig } = useAuthedConfig(getNotionConfig, token, onLogout)

  async function saveToken(value) {
    const data = await saveNotionToken(token, value)
    patchConfig({ tokenConfigured: data.tokenConfigured })
  }

  if (error || !config) return <AdminSectionStatus title="Notion" error={error} />

  return (
    <>
      <AdminSection title="Notion integration">
        <p className="admin__muted">
          Lets the assistant search and read pages and databases from Notion. It only sees what is shared with the
          integration. The token is stored in the database and never shown again after saving.
        </p>

        <StatusRow configured={config.tokenConfigured} />
      </AdminSection>

      {config.tokenConfigured && <IndexStatus index={config.index} error={config.indexError} />}

      <AdminSection title="Setup">
        <ol className="admin__steps">
          <li>
            In Notion, open <strong>Settings → Connections → Develop or manage integrations</strong> and create a{' '}
            <strong>new internal integration</strong>.
          </li>
          <li>
            Copy its <strong>Internal Integration Secret</strong> (it starts with <code>ntn_</code>).
          </li>
          <li>
            <strong>Share</strong> the pages/databases you want the assistant to read with the integration (open a page
            → <strong>•••</strong> → <strong>Connections</strong> → add it). This sharing is the entire access boundary.
          </li>
          <li>Paste the secret below. It is stored write-only and never shown again.</li>
        </ol>

        <SecretField
          placeholder="ntn_..."
          configuredPlaceholder="Paste a new token to replace it"
          configured={config.tokenConfigured}
          onSave={saveToken}
          onLogout={onLogout}
          saveLabel="Save token"
        />
      </AdminSection>
    </>
  )
}

function IndexStatus({ index, error }) {
  if (error) return <AdminSectionStatus title="Search index" error={error} />

  return (
    <AdminSection title="Search index">
      <p className="admin__muted">
        The assistant finds pages and database rows by what they say through an index refreshed every 15 minutes. It
        only holds what is shared with the integration: to add a page, open it in Notion and add the integration from{' '}
        <strong>•••</strong> → <strong>Connections</strong>.
      </p>

      <dl className="admin__kv">
        <div className="admin__kv-row">
          <dt>Pages</dt>
          <dd>{index.pages}</dd>
        </div>
        <div className="admin__kv-row">
          <dt>Database rows</dt>
          <dd>{index.rows}</dd>
        </div>
        <div className="admin__kv-row">
          <dt>Last refresh</dt>
          <dd>{formatDateTime(index.lastSyncAt)}</dd>
        </div>
      </dl>

      {index.syncing && <p className="admin__muted">Indexing now: the page count grows as pages come in.</p>}
      {index.lastError && <p className="alert alert--error">The last refresh failed: {index.lastError}</p>}
    </AdminSection>
  )
}

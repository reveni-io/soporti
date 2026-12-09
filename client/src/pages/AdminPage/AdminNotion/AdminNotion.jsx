import { getNotionConfig, saveNotionToken } from '../../../services/services.js'
import { useAuthedConfig } from '../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { formatDateTime } from '../dates.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import AdminSectionStatus from '../AdminSectionStatus/AdminSectionStatus.jsx'
import SecretField from '../SecretField/SecretField.jsx'
import StatusRow from '../StatusRow/StatusRow.jsx'
import { useUnreadBlocks } from './hooks/useUnreadBlocks/useUnreadBlocks.js'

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

      {config.tokenConfigured && <IndexStatus index={config.index} token={token} onLogout={onLogout} />}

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

function IndexStatus({ index, token, onLogout }) {
  return (
    <AdminSection title="Search index">
      <p className="admin__muted">
        The assistant finds pages by what they say through an index refreshed every 15 minutes. Database rows are left
        out.
      </p>

      <dl className="admin__kv">
        <div className="admin__kv-row">
          <dt>Pages</dt>
          <dd>{index.pages}</dd>
        </div>
        <div className="admin__kv-row">
          <dt>Last refresh</dt>
          <dd>{formatDateTime(index.lastSyncAt)}</dd>
        </div>
      </dl>

      {index.syncing && <p className="admin__muted">Indexing now: the page count grows as pages come in.</p>}
      {index.lastError && <p className="alert alert--error">The last refresh failed: {index.lastError}</p>}
      {index.unread.length > 0 && <UnreadPages pages={index.unread} token={token} onLogout={onLogout} />}
    </AdminSection>
  )
}

function UnreadPages({ pages, token, onLogout }) {
  return (
    <>
      <p className="admin__muted">
        These pages hold blocks the integration cannot read, mostly sub-pages not shared with it, and those sub-pages
        are left out of the search. Show a page's blocks, open each one in Notion and share it with the integration (
        <strong>•••</strong> → <strong>Connections</strong>).
      </p>

      <div className="admin__table-wrap">
        <table className="admin__table">
          <thead>
            <tr>
              <th>Page</th>
              <th>Unread blocks</th>
              <th>Blocks</th>
            </tr>
          </thead>
          <tbody>
            {pages.map(page => (
              <UnreadPageRow key={page.id} page={page} token={token} onLogout={onLogout} />
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

function UnreadPageRow({ page, token, onLogout }) {
  const { blocks, loading, error, load } = useUnreadBlocks({ token, page, onLogout })

  return (
    <tr>
      <td>
        <a className="admin__link" href={page.url} target="_blank" rel="noreferrer">
          {page.title}
        </a>
      </td>
      <td>{page.unreadBlocks}</td>
      <td>
        <UnreadBlockLinks blocks={blocks} loading={loading} error={error} onShow={load} />
      </td>
    </tr>
  )
}

function UnreadBlockLinks({ blocks, loading, error, onShow }) {
  if (error) return <p className="alert alert--error">{error}</p>
  if (!blocks) {
    return (
      <button type="button" className="btn btn--secondary btn--sm" onClick={onShow} disabled={loading}>
        {loading ? 'Loading...' : 'Show blocks'}
      </button>
    )
  }
  if (blocks.length === 0) return <span className="admin__muted">None left</span>

  return (
    <ul className="admin__chips">
      {blocks.map((block, index) => (
        <li key={block.id} className="chip">
          <a className="admin__link" href={block.url} target="_blank" rel="noreferrer">
            Block {index + 1}
          </a>
        </li>
      ))}
    </ul>
  )
}

import { useState } from 'react'
import { getNotionConfig, saveNotionToken } from '../../../services/services.js'
import { useAuthedConfig } from '../../../hooks/useAuthedConfig/useAuthedConfig.js'
import Icon from '../../../common/Icon/Icon.jsx'
import { formatDateTime } from '../dates.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import AdminSectionStatus from '../AdminSectionStatus/AdminSectionStatus.jsx'
import SecretField from '../SecretField/SecretField.jsx'
import StatusRow from '../StatusRow/StatusRow.jsx'
import './AdminNotion.css'

const CHEVRON_SIZE = 14
const UNTITLED_BLOCK = 'Untitled block'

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
        The assistant finds pages and database rows by what they say through an index refreshed every 15 minutes.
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
      {index.unread.length > 0 && <UnreadPages pages={index.unread} />}
    </AdminSection>
  )
}

function UnreadPages({ pages }) {
  return (
    <>
      <p className="admin__muted">
        These pages hold blocks the integration has no access to, such as sub-pages or databases not shared with it, and
        they are left out of the search. Open a page to list them by the section they come after, open each one in
        Notion and share it with the integration (<strong>•••</strong> → <strong>Connections</strong>).
      </p>

      <ul className="admin-notion__unread">
        {pages.map(page => (
          <UnreadPage key={page.id} page={page} />
        ))}
      </ul>
    </>
  )
}

function UnreadPage({ page }) {
  const [isOpen, setIsOpen] = useState(false)
  const listId = `admin-notion-unread-${page.id}`

  function handleToggle() {
    setIsOpen(!isOpen)
  }

  return (
    <li className="admin-notion__unread-page">
      <button
        type="button"
        className="admin-notion__unread-toggle"
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={handleToggle}
      >
        <Icon name="chevron-down" size={CHEVRON_SIZE} className="admin-notion__chevron" />
        <span className="admin-notion__unread-title">{page.title}</span>
        <span className="admin__muted">{page.unreadBlocks} unread</span>
      </button>

      <div id={listId} className="admin-notion__unread-blocks" hidden={!isOpen}>
        <UnreadBlockLinks blocks={page.blocks} />
      </div>
    </li>
  )
}

function UnreadBlockLinks({ blocks }) {
  if (blocks.length === 0) return <p className="admin__muted">Listed after the next refresh.</p>

  return (
    <ul className="admin-notion__block-links">
      {labelBlocks(blocks).map(({ block, label }) => (
        <li key={block.id}>
          <a className="admin__link" href={block.url} target="_blank" rel="noreferrer">
            {label}
          </a>
        </li>
      ))}
    </ul>
  )
}

function labelBlocks(blocks) {
  const names = blocks.map(block => (block.section ? `After ${block.section}` : UNTITLED_BLOCK))

  return blocks.map((block, index) => {
    const name = names[index]
    const total = names.filter(other => other === name).length

    if (total === 1) return { block, label: name }

    const position = names.slice(0, index + 1).filter(other => other === name).length

    return { block, label: `${name} (${position})` }
  })
}

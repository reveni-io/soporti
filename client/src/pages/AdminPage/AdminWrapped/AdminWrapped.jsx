import { useState } from 'react'
import { getWrappedSettings, saveWrappedEdition, saveWrappedVisibleUntil } from '../../../services/services.js'
import { useAuthedConfig } from '../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { useSaveField } from '../../../hooks/useSaveField/useSaveField.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import AdminSectionStatus from '../AdminSectionStatus/AdminSectionStatus.jsx'
import StatusRow from '../StatusRow/StatusRow.jsx'
import ValueField from '../ValueField/ValueField.jsx'
import './AdminWrapped.css'

const JSON_INDENT = 2
const EDITION_ROWS = 14

function formatEdition(edition) {
  return edition ? JSON.stringify(edition, null, JSON_INDENT) : ''
}

export default function AdminWrapped({ token, onLogout }) {
  const { config, error, patchConfig } = useAuthedConfig(getWrappedSettings, token, onLogout)

  async function saveEdition(text) {
    const data = await saveWrappedEdition(token, text)
    patchConfig({ edition: data.edition })
  }

  async function saveVisibleUntil(day) {
    const data = await saveWrappedVisibleUntil(token, day)
    patchConfig({ visibleUntil: data.visibleUntil })
  }

  if (error || !config) return <AdminSectionStatus title="Wrapped" error={error} />

  const { edition } = config

  return (
    <>
      <AdminSection title="Soporti Wrapped">
        <p className="admin__muted">
          A look back at the year that everyone plays from the chat, at <code>/wrapped</code>. The team&apos;s figures
          come from the edition saved here; each person&apos;s own card is computed from their runs in the
          edition&apos;s period. The chat shows nothing until an edition is saved.
        </p>

        <StatusRow configured={Boolean(edition)} configuredLabel="live" unconfiguredLabel="no edition" />
        {edition && (
          <p className="admin__muted">
            Edition {edition.year}: {edition.from} to {edition.to} ({edition.timeZone}).
          </p>
        )}
      </AdminSection>

      <AdminSection title="Edition">
        <p className="admin__muted">
          Paste the edition as JSON. Its format is checked before it is saved, and an empty edition takes the Wrapped
          down.
        </p>

        <EditionField savedValue={formatEdition(edition)} onSave={saveEdition} onLogout={onLogout} />
      </AdminSection>

      <AdminSection title="Visible until">
        <p className="admin__muted">
          The last day it can be played, in the edition&apos;s time zone. After it, the chat stops showing it and{' '}
          <code>/wrapped</code> says there is none. Without a date it stays up until the edition is cleared.
        </p>

        <ValueField
          type="date"
          savedValue={config.visibleUntil}
          onSave={saveVisibleUntil}
          onLogout={onLogout}
          saveLabel="Save date"
          removable
          removeLabel="No end date"
        />
      </AdminSection>
    </>
  )
}

function EditionField({ savedValue, onSave, onLogout }) {
  const [edited, setEdited] = useState(null)
  const { saving, error, savedAt, save } = useSaveField(onLogout)

  const value = edited ?? savedValue
  const dirty = value.trim() !== savedValue

  function handleSubmit(event) {
    event.preventDefault()
    save(async () => {
      await onSave(value.trim())
      setEdited(null)
    })
  }

  return (
    <>
      {error && <p className="alert alert--error">{error}</p>}

      <form className="admin__form" onSubmit={handleSubmit}>
        <textarea
          className="textarea admin-wrapped__edition"
          aria-label="Edition JSON"
          rows={EDITION_ROWS}
          spellCheck={false}
          placeholder='{ "year": 2031, "from": "2031-03-03", ... }'
          value={value}
          onChange={event => setEdited(event.target.value)}
          disabled={saving}
        />
        <div className="admin__form admin__form--row">
          <button className="btn btn--primary" type="submit" disabled={saving || !dirty}>
            {saving ? 'Saving...' : 'Save edition'}
          </button>
          {!error && savedAt && !dirty && <span className="admin__saved">Saved</span>}
        </div>
      </form>
    </>
  )
}

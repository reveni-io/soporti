import { useState } from 'react'
import DeleteControl from '../../../common/DeleteControl/DeleteControl.jsx'
import { deleteFlowTemplate, getFlowTemplates, listFlows, shareFlowTemplate } from '../../../services/services.js'
import { useAuthedConfig } from '../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { useSaveField } from '../../../hooks/useSaveField/useSaveField.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import AdminSectionStatus from '../AdminSectionStatus/AdminSectionStatus.jsx'

const TITLE = 'Flow templates'
const ABOUT_MAX_LENGTH = 200

export default function AdminFlowTemplates({ token, onLogout }) {
  const { config: shared, error: sharedError, reload } = useAuthedConfig(getFlowTemplates, token, onLogout)
  const { config: own, error: ownError } = useAuthedConfig(listFlows, token, onLogout)
  const remover = useSaveField(onLogout)

  const loadError = sharedError ?? ownError
  if (loadError || !shared || !own) return <AdminSectionStatus title={TITLE} error={loadError} />

  async function handleDelete(id) {
    if (await remover.save(() => deleteFlowTemplate(token, id))) reload()
  }

  return (
    <AdminSection title={TITLE}>
      <p className="admin__muted">
        Share one of your flows and everyone sees a copy of it under “Start from one that works” in Flows. Each person
        starts their own flow from it and picks their own Zendesk view, bot, guard, Shortcut team and who answers.
        Changing your flow later does not change the copy.
      </p>
      {remover.error && <p className="alert alert--error">{remover.error}</p>}
      {shared.templates.length === 0 && <p className="admin__muted">Nothing shared yet.</p>}
      {shared.templates.length > 0 && (
        <div className="admin__table-wrap">
          <table className="admin__table">
            <thead>
              <tr>
                <th>Flow</th>
                <th>What it does</th>
                <th>Blocks</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {shared.templates.map(template => (
                <tr key={template.id}>
                  <td>{template.name}</td>
                  <td>{template.about}</td>
                  <td>{template.graph.blocks.length}</td>
                  <td>
                    <DeleteControl
                      label="Delete"
                      question={`Stop sharing “${template.name}”?`}
                      busy={remover.saving}
                      onDelete={() => handleDelete(template.id)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ShareForm flows={own.flows} token={token} onLogout={onLogout} onShared={reload} />
    </AdminSection>
  )
}

function ShareForm({ flows, token, onLogout, onShared }) {
  const [flowId, setFlowId] = useState('')
  const [about, setAbout] = useState('')
  const { saving, error, save } = useSaveField(onLogout)

  if (flows.length === 0) return <p className="admin__muted">Draw a flow in Flows to share it here.</p>

  async function handleSubmit(event) {
    event.preventDefault()

    const isShared = await save(() => shareFlowTemplate(token, { flowId: Number(flowId), about }))

    if (!isShared) return

    setFlowId('')
    setAbout('')
    onShared()
  }

  return (
    <>
      {error && <p className="alert alert--error">{error}</p>}
      <form className="admin__form admin__form--row" onSubmit={handleSubmit}>
        <select
          className="input input--select"
          aria-label="Flow to share"
          value={flowId}
          onChange={event => setFlowId(event.target.value)}
          disabled={saving}
        >
          <option value="">Pick one of your flows</option>
          {flows.map(flow => (
            <option key={flow.id} value={flow.id}>
              {flow.name}
            </option>
          ))}
        </select>
        <input
          className="input"
          aria-label="What it does"
          placeholder="What it does, e.g. Answers legal emails and asks you before sending"
          maxLength={ABOUT_MAX_LENGTH}
          value={about}
          onChange={event => setAbout(event.target.value)}
          disabled={saving}
        />
        <button className="btn btn--primary" type="submit" disabled={saving || !flowId || !about.trim()}>
          {saving ? 'Sharing...' : 'Share with everyone'}
        </button>
      </form>
    </>
  )
}

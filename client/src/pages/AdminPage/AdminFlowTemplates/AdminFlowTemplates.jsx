import DeleteControl from '../../../common/DeleteControl/DeleteControl.jsx'
import { deleteFlowTemplate, getFlowTemplates } from '../../../services/services.js'
import { useAuthedConfig } from '../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { useFlows } from '../../../hooks/useFlows/useFlows.js'
import { useSaveField } from '../../../hooks/useSaveField/useSaveField.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import AdminSectionStatus from '../AdminSectionStatus/AdminSectionStatus.jsx'
import { useShareFlowTemplate } from '../hooks/useShareFlowTemplate/useShareFlowTemplate.js'

const TITLE = 'Flow templates'
const ABOUT_MAX_LENGTH = 200
const SHARING_LABEL = 'Sharing...'
const SHARE_LABEL = 'Share with everyone'

export default function AdminFlowTemplates({ token, onLogout }) {
  const { config: shared, error: sharedError, reload } = useAuthedConfig(getFlowTemplates, token, onLogout)
  const { flows, loading: flowsLoading, error: flowsError } = useFlows(token, onLogout)
  const remover = useSaveField(onLogout)
  const sharing = useShareFlowTemplate({ token, onLogout, onShared: reload })

  if (!shared || flowsLoading) return <AdminSectionStatus title={TITLE} error={sharedError} />

  async function handleDelete(id) {
    if (await remover.save(() => deleteFlowTemplate(token, id))) reload()
  }

  return (
    <AdminSection title={TITLE}>
      <p className="admin__muted">
        Share one of your flows and everyone sees a copy of it under “Start from one that works” in Flows. Each person
        starts their own flow from it and picks their own Zendesk view, Slack channel, bot, guard, Shortcut team and who
        answers. Changing your flow later does not change the copy.
      </p>
      {sharedError && <p className="alert alert--error">{sharedError}</p>}
      {remover.error && <p className="alert alert--error">{remover.error}</p>}
      <SharedTemplates templates={shared.templates} isBusy={remover.saving} onDelete={handleDelete} />
      <ShareForm flows={flows} flowsError={flowsError} sharing={sharing} />
    </AdminSection>
  )
}

function SharedTemplates({ templates, isBusy, onDelete }) {
  if (templates.length === 0) return <p className="admin__muted">Nothing shared yet.</p>

  return (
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
          {templates.map(template => (
            <tr key={template.id}>
              <td>{template.name}</td>
              <td>{template.about}</td>
              <td>{template.graph.blocks.length}</td>
              <td>
                <DeleteControl
                  label="Delete"
                  question={`Stop sharing “${template.name}”?`}
                  busy={isBusy}
                  onDelete={() => onDelete(template.id)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ShareForm({ flows, flowsError, sharing }) {
  const { flowId, setFlowId, about, setAbout, saving, error, canShare, handleShare } = sharing

  if (flowsError) return <p className="alert alert--error">{flowsError}</p>
  if (flows.length === 0) return <p className="admin__muted">Draw a flow in Flows to share it here.</p>

  function handleSubmit(event) {
    event.preventDefault()
    handleShare()
  }

  function handleFlowChange(event) {
    setFlowId(event.target.value)
  }

  function handleAboutChange(event) {
    setAbout(event.target.value)
  }

  const shareLabel = saving ? SHARING_LABEL : SHARE_LABEL

  return (
    <>
      {error && <p className="alert alert--error">{error}</p>}
      <form className="admin__form admin__form--row" onSubmit={handleSubmit}>
        <select
          className="input input--select"
          aria-label="Flow to share"
          value={flowId}
          onChange={handleFlowChange}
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
          onChange={handleAboutChange}
          disabled={saving}
        />
        <button className="btn btn--primary" type="submit" disabled={saving || !canShare}>
          {shareLabel}
        </button>
      </form>
    </>
  )
}

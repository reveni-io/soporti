import { useState } from 'react'
import { useOverlayDismiss } from '../../../hooks/useOverlayDismiss/useOverlayDismiss.js'
import ApiKeysTab from './ApiKeysTab/ApiKeysTab.jsx'
import AppTab from './AppTab/AppTab.jsx'
import ConnectionsTab from './ConnectionsTab/ConnectionsTab.jsx'
import CustomInstructionsTab from './CustomInstructionsTab/CustomInstructionsTab.jsx'
import PasskeysTab from './PasskeysTab/PasskeysTab.jsx'
import SkillsTab from './SkillsTab/SkillsTab.jsx'
import './SettingsModal.css'

const TABS = [
  { id: 'instructions', label: 'Custom instructions' },
  { id: 'skills', label: 'Skills' },
  { id: 'passkeys', label: 'Passkeys' },
  { id: 'connections', label: 'Connections' },
  { id: 'api-keys', label: 'API keys' },
  { id: 'app', label: 'App' },
]

export default function SettingsModal({
  token,
  isImpersonating,
  onClose,
  onLogout,
  skills,
  selectedSources,
  onConnectionsChange,
  push,
}) {
  const [activeTab, setActiveTab] = useState('instructions')
  const overlayProps = useOverlayDismiss(onClose)
  const tabs = isImpersonating ? TABS.filter(tab => tab.id !== 'passkeys') : TABS

  return (
    <div className="modal-overlay" {...overlayProps}>
      <div className="modal settings-modal">
        <div className="modal__header">
          <h3 className="modal__title">Settings</h3>
          <button className="modal__close" onClick={onClose} aria-label="Close">
            &times;
          </button>
        </div>

        <div className="settings-modal__tabs" role="tablist">
          {tabs.map(tab => {
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`settings-modal__tab${activeTab === tab.id ? ' settings-modal__tab--active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {activeTab === 'instructions' && <CustomInstructionsTab token={token} onLogout={onLogout} />}
        {activeTab === 'skills' && <SkillsTab token={token} onLogout={onLogout} skills={skills} />}
        {activeTab === 'connections' && (
          <ConnectionsTab token={token} onLogout={onLogout} onConnectionsChange={onConnectionsChange} />
        )}
        {activeTab === 'passkeys' && !isImpersonating && <PasskeysTab token={token} onLogout={onLogout} />}
        {activeTab === 'api-keys' && <ApiKeysTab token={token} onLogout={onLogout} selectedSources={selectedSources} />}
        {activeTab === 'app' && <AppTab push={push} />}

        <div className="modal__actions">
          <button className="btn btn--secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

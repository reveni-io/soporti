import { useRef } from 'react'
import {
  deleteVoiceAvatar,
  getVoiceSettings,
  saveVoice,
  saveVoiceEnabled,
  uploadVoiceAvatar,
} from '../../../services/services.js'
import { useAuthedConfig } from '../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { useSaveField } from '../../../hooks/useSaveField/useSaveField.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import AdminSectionStatus from '../AdminSectionStatus/AdminSectionStatus.jsx'
import SelectField from '../SelectField/SelectField.jsx'
import StatusRow from '../StatusRow/StatusRow.jsx'
import ToggleField from '../ToggleField/ToggleField.jsx'
import './AdminVoice.css'

const BYTES_PER_MB = 1024 * 1024
const GLB_ACCEPT = '.glb,model/gltf-binary'
const GLB_EXTENSION_RE = /\.glb$/i

function formatSize(bytes) {
  return `${(bytes / BYTES_PER_MB).toFixed(1)} MB`
}

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

function describeStatus({ enabled, configured, supported }) {
  if (!enabled) return 'off'
  if (!configured) return 'needs an OpenAI API key'
  if (!supported) return 'needs Node.js 22 or later on the server'

  return 'on'
}

function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

export default function AdminVoice({ token, onLogout }) {
  const { config, error, patchConfig } = useAuthedConfig(getVoiceSettings, token, onLogout)

  async function handleSaveEnabled(enabled) {
    const data = await saveVoiceEnabled(token, enabled)
    patchConfig({ enabled: data.enabled })
  }

  async function handleSaveVoice(voice) {
    const data = await saveVoice(token, voice)
    patchConfig({ voice: data.voice })
  }

  if (error || !config) return <AdminSectionStatus title="Voice" error={error} />

  return (
    <>
      <AdminSection title="Voice mode">
        <p className="admin__muted">
          People can talk to Soporti out loud from the chat: it listens, answers with the same sources, skills and tools
          as the text chat, and reads the answer aloud. Transcription and speech run on OpenAI with the API key from the
          LLM section, whichever provider writes the answers.
        </p>

        <StatusRow
          configured={config.enabled && config.configured && config.supported}
          configuredLabel="on"
          unconfiguredLabel={describeStatus(config)}
        />

        <ToggleField
          enabled={config.enabled}
          label="Voice mode"
          hint="Shows the voice button beside the chat composer for everyone. Off by default."
          onSave={handleSaveEnabled}
          onLogout={onLogout}
        />
      </AdminSection>

      <AdminSection title="Voice">
        <p className="admin__muted">The voice that reads the answers aloud.</p>

        <SelectField
          savedValue={config.voice}
          options={config.voices.map(voice => ({ value: voice, label: capitalize(voice) }))}
          ariaLabel="Voice"
          saveLabel="Save voice"
          onSave={handleSaveVoice}
          onLogout={onLogout}
        />
      </AdminSection>

      <AdminSection title="Avatar">
        <p className="admin__muted">
          An optional 3D head that moves its lips while it talks: a binary glTF (<code>.glb</code>) up to{' '}
          {config.maxAvatarMb} MB with ARKit-style shape keys (<code>jawOpen</code>, <code>mouthFunnel</code>,{' '}
          <code>eyeBlinkLeft</code>…) and a <code>HeadPivot</code> node to turn the head. Without one, voice mode shows
          an animated orb.
        </p>

        <AvatarField
          avatar={config.avatar}
          maxMb={config.maxAvatarMb}
          token={token}
          onLogout={onLogout}
          onChange={avatar => patchConfig({ avatar })}
        />
      </AdminSection>
    </>
  )
}

function AvatarField({ avatar, maxMb, token, onLogout, onChange }) {
  const inputRef = useRef(null)
  const { saving, error, save } = useSaveField(onLogout)

  function checkFile(file) {
    if (!GLB_EXTENSION_RE.test(file.name)) throw new Error('Choose a .glb file.')
    if (file.size > maxMb * BYTES_PER_MB) throw new Error(`The avatar is too large (max ${maxMb} MB).`)
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    save(async () => {
      checkFile(file)
      const data = await uploadVoiceAvatar(token, file)
      onChange(data.avatar)
    })
  }

  function handleRemove() {
    save(async () => {
      await deleteVoiceAvatar(token)
      onChange(null)
    })
  }

  return (
    <>
      {error && <p className="alert alert--error">{error}</p>}

      <div className="admin-voice__avatar">
        <p className="admin-voice__avatar-status">
          {avatar ? (
            <>
              <span className="badge badge--success">uploaded</span> {formatSize(avatar.bytes)} ·{' '}
              {formatDate(avatar.updatedAt)}
            </>
          ) : (
            <span className="badge">no avatar</span>
          )}
        </p>

        <input
          ref={inputRef}
          type="file"
          accept={GLB_ACCEPT}
          className="admin-voice__file"
          aria-label="Avatar file"
          onChange={handleFileChange}
        />
        <button type="button" className="btn btn--primary" onClick={() => inputRef.current?.click()} disabled={saving}>
          {saving ? 'Saving...' : avatar ? 'Replace avatar' : 'Upload avatar'}
        </button>
        {avatar && (
          <button type="button" className="btn btn--secondary" onClick={handleRemove} disabled={saving}>
            Remove
          </button>
        )}
      </div>
    </>
  )
}

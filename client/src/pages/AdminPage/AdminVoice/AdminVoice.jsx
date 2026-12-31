import { useRef } from 'react'
import {
  deleteVoiceAvatar,
  getVoiceSettings,
  saveCartesiaApiKey,
  saveCartesiaVoice,
  saveVoice,
  saveVoiceEnabled,
  saveVoiceProvider,
  uploadVoiceAvatar,
} from '../../../services/services.js'
import { useAuthedConfig } from '../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { useSaveField } from '../../../hooks/useSaveField/useSaveField.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import AdminSectionStatus from '../AdminSectionStatus/AdminSectionStatus.jsx'
import SecretField from '../SecretField/SecretField.jsx'
import StatusRow from '../StatusRow/StatusRow.jsx'
import ToggleField from '../ToggleField/ToggleField.jsx'
import VoicePicker from './VoicePicker/VoicePicker.jsx'
import './AdminVoice.css'

const BYTES_PER_MB = 1024 * 1024
const GLB_ACCEPT = '.glb,model/gltf-binary'
const GLB_EXTENSION_RE = /\.glb$/i
const CARTESIA = 'cartesia'
const PROVIDER_HINTS = {
  openai: 'Uses the API key of the LLM section',
  cartesia: 'Needs its own API key',
}

function formatSize(bytes) {
  return `${(bytes / BYTES_PER_MB).toFixed(1)} MB`
}

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

function describeMissingSpeech({ provider, cartesia }) {
  if (provider !== CARTESIA) return 'needs an OpenAI API key'
  if (!cartesia.keyConfigured) return 'needs a Cartesia API key'

  return 'needs a Cartesia voice'
}

function describeStatus(config) {
  if (!config.enabled) return 'off'
  if (!config.listeningConfigured) return 'needs an OpenAI API key to listen'
  if (!config.speechConfigured) return describeMissingSpeech(config)
  if (!config.supported) return 'needs Node.js 22 or later on the server'

  return 'on'
}

function capitalize(word) {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

function chosenVoice(config) {
  if (config.provider === CARTESIA) return config.cartesia.voice

  return { id: config.voice, name: capitalize(config.voice) }
}

export default function AdminVoice({ token, onLogout }) {
  const { config, error, patchConfig, reload } = useAuthedConfig(getVoiceSettings, token, onLogout)

  async function handleSaveEnabled(enabled) {
    const data = await saveVoiceEnabled(token, enabled)
    patchConfig({ enabled: data.enabled })
  }

  async function handleSaveProvider(provider) {
    await saveVoiceProvider(token, provider)
    reload()
  }

  async function handleSaveCartesiaKey(key) {
    await saveCartesiaApiKey(token, key)
    reload()
  }

  async function handleUseVoice(voice) {
    if (config.provider === CARTESIA) {
      await saveCartesiaVoice(token, voice.id)
      reload()
      return
    }

    const data = await saveVoice(token, voice.id)
    patchConfig({ voice: data.voice })
  }

  if (error || !config) return <AdminSectionStatus title="Voice" error={error} />

  const isCartesia = config.provider === CARTESIA
  const chosen = chosenVoice(config)

  return (
    <>
      <AdminSection title="Provider">
        <p className="admin__muted">
          Who reads the answers aloud when people talk to Soporti. Listening always runs on OpenAI with the API key from
          the LLM section, whichever provider writes the answers.
        </p>

        <ProviderField
          provider={config.provider}
          providers={config.providers}
          onSave={handleSaveProvider}
          onLogout={onLogout}
        />

        {isCartesia && (
          <>
            <p className="admin__muted">
              Cartesia API key{' '}
              {config.cartesia.keyConfigured ? (
                <span className="badge badge--success">saved</span>
              ) : (
                <span className="badge">not saved</span>
              )}
            </p>
            <SecretField
              placeholder="Cartesia API key (sk_car_…)"
              configuredPlaceholder="Write a new key to replace it"
              configured={config.cartesia.keyConfigured}
              saveLabel={config.cartesia.keyConfigured ? 'Replace key' : 'Save key'}
              removeLabel="Remove key"
              onSave={handleSaveCartesiaKey}
              onLogout={onLogout}
            />
          </>
        )}
      </AdminSection>

      <AdminSection title="Voice">
        <p className="admin__muted">
          In use: <strong className="admin-voice__chosen">{chosen?.name ?? 'none yet'}</strong>
        </p>

        {isCartesia && config.cartesia.voiceMissing && (
          <p className="alert alert--error">Cartesia no longer has {chosen.name}: choose another voice.</p>
        )}

        <VoiceChoice config={config} token={token} chosenId={chosen?.id} onUse={handleUseVoice} onLogout={onLogout} />
      </AdminSection>

      <AdminSection title="Voice mode">
        <p className="admin__muted">
          People can talk to Soporti out loud from the chat: it listens, answers with the same sources, skills and tools
          as the text chat, and reads the answer aloud with the voice above.
        </p>

        <StatusRow
          configured={config.enabled && config.configured && config.supported}
          configuredLabel="on"
          unconfiguredLabel={describeStatus(config)}
        />

        <ToggleField
          enabled={config.enabled}
          label="Voice mode in the chat"
          hint="Shows the voice button beside the chat composer for everyone. Off by default."
          onSave={handleSaveEnabled}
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

function VoiceChoice({ config, token, chosenId, onUse, onLogout }) {
  const isCartesia = config.provider === CARTESIA

  if (isCartesia && !config.cartesia.keyConfigured) {
    return <p className="admin__muted">Save the Cartesia API key to browse its voices.</p>
  }

  return (
    <VoicePicker
      key={config.provider}
      token={token}
      provider={config.provider}
      chosenId={chosenId}
      filterByLanguage={isCartesia}
      onUse={onUse}
      onLogout={onLogout}
    />
  )
}

function ProviderField({ provider, providers, onSave, onLogout }) {
  const { saving, error, save } = useSaveField(onLogout)

  function handlePick(id) {
    if (id === provider) return
    save(() => onSave(id))
  }

  return (
    <>
      {error && <p className="alert alert--error">{error}</p>}

      <div className="admin-voice__providers" role="group" aria-label="Voice provider">
        {providers.map(option => (
          <button
            key={option.id}
            type="button"
            className="admin-voice__provider"
            aria-pressed={option.id === provider}
            disabled={saving}
            onClick={() => handlePick(option.id)}
          >
            <strong className="admin-voice__provider-name">{option.label}</strong>
            <span className="admin-voice__provider-hint">{PROVIDER_HINTS[option.id]}</span>
          </button>
        ))}
      </div>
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

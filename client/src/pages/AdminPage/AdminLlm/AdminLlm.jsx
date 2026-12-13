import {
  getLlmConfig,
  saveAnthropicApiKey,
  saveAnthropicModel,
  saveLlmChannelModel,
  saveLlmChannelProvider,
  saveLlmProvider,
  saveOpenAIApiKey,
  saveOpenAIModel,
  saveOpenRouterApiKey,
  saveOpenRouterModel,
  saveReasoningEffort,
} from '../../../services/services.js'
import { useAuthedConfig } from '../../../hooks/useAuthedConfig/useAuthedConfig.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import AdminSectionStatus from '../AdminSectionStatus/AdminSectionStatus.jsx'
import SecretField from '../SecretField/SecretField.jsx'
import SelectField from '../SelectField/SelectField.jsx'
import StatusRow from '../StatusRow/StatusRow.jsx'
import ValueField from '../ValueField/ValueField.jsx'
import { FOLLOW_ACTIVE_PROVIDER, LLM_CHANNEL_DETAILS } from './channels.js'

export default function AdminLlm({ token, onLogout }) {
  const { config, error, patchConfig } = useAuthedConfig(getLlmConfig, token, onLogout)

  function saveField(saveValue, { configKey, responseKey }) {
    return async function save(value) {
      const data = await saveValue(token, value)
      patchConfig({ [configKey]: data[responseKey] })
    }
  }

  function saveChannelField(saveValue, channelId, field) {
    return async function save(value) {
      const data = await saveValue(token, channelId, value)
      patchConfig(prev => ({
        channels: prev.channels.map(channel =>
          channel.id === channelId ? { ...channel, [field]: data[field], configured: data.configured } : channel
        ),
      }))
    }
  }

  if (error || !config) return <AdminSectionStatus title="LLM" error={error} />

  const providerOptions = config.providers.map(provider => ({ value: provider.id, label: provider.label }))

  return (
    <>
      <AdminSection title="Active provider">
        <p className="admin__muted">
          The provider every agent runs on unless its channel below picks another one. Only the providers in use need
          credentials — the other one keeps whatever you saved for it.
        </p>

        <SelectField
          savedValue={config.provider}
          options={providerOptions}
          ariaLabel="Active provider"
          saveLabel="Save provider"
          onSave={saveField(saveLlmProvider, { configKey: 'provider', responseKey: 'provider' })}
          onLogout={onLogout}
        />
      </AdminSection>

      <AdminSection title="Model per channel">
        <p className="admin__muted">
          Run each channel on its own provider and model, for example a cheaper one for bots and routines. A channel
          left empty follows the active provider and its model below; the provider it picks needs its API key here.
        </p>

        {config.channels.map(channel => (
          <ChannelFields
            key={channel.id}
            channel={channel}
            providerOptions={providerOptions}
            onSaveProvider={saveChannelField(saveLlmChannelProvider, channel.id, 'provider')}
            onSaveModel={saveChannelField(saveLlmChannelModel, channel.id, 'model')}
            onLogout={onLogout}
          />
        ))}
      </AdminSection>

      <AdminSection title="Reasoning effort">
        <p className="admin__muted">
          How much the model thinks before answering. It applies to every agent run — chat, PR reviews, scheduled
          questions and auto-diagnosis alike. Lower effort means fewer tokens, faster replies and fewer tool calls;
          higher effort means deeper reasoning at a higher cost.
        </p>

        <SelectField
          savedValue={config.reasoningEffort}
          options={config.reasoningEffortLevels.map(level => ({ value: level, label: level }))}
          ariaLabel="Reasoning effort"
          saveLabel="Save effort"
          onSave={saveField(saveReasoningEffort, { configKey: 'reasoningEffort', responseKey: 'effort' })}
          onLogout={onLogout}
        />
      </AdminSection>

      <AdminSection title="OpenAI API key">
        <p className="admin__muted">Stored in the database and never shown again after saving.</p>

        <StatusRow configured={config.openaiApiKeyConfigured} />

        <SecretField
          placeholder="sk-..."
          configuredPlaceholder="Paste a new key to replace it"
          configured={config.openaiApiKeyConfigured}
          onSave={saveField(saveOpenAIApiKey, { configKey: 'openaiApiKeyConfigured', responseKey: 'apiKeyConfigured' })}
          onLogout={onLogout}
          saveLabel="Save key"
        />
      </AdminSection>

      <AdminSection title="OpenAI model">
        <p className="admin__muted">
          Required while OpenAI is the active provider — there is no default, so the assistant stays disabled until you
          set one. Any model available to your API key works (e.g. <code>gpt-4o</code>, <code>gpt-5.2-codex</code>).
        </p>

        <ValueField
          savedValue={config.openaiModel}
          onSave={saveField(saveOpenAIModel, { configKey: 'openaiModel', responseKey: 'model' })}
          onLogout={onLogout}
          placeholder="gpt-4o"
          saveLabel="Save model"
        />
      </AdminSection>

      <AdminSection title="Anthropic API key">
        <p className="admin__muted">
          Stored in the database and never shown again after saving. Create one at{' '}
          <a className="admin__link" href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">
            platform.claude.com
          </a>
          .
        </p>

        <StatusRow configured={config.anthropicApiKeyConfigured} />

        <SecretField
          placeholder="sk-ant-..."
          configuredPlaceholder="Paste a new key to replace it"
          configured={config.anthropicApiKeyConfigured}
          onSave={saveField(saveAnthropicApiKey, {
            configKey: 'anthropicApiKeyConfigured',
            responseKey: 'apiKeyConfigured',
          })}
          onLogout={onLogout}
          saveLabel="Save Anthropic key"
        />
      </AdminSection>

      <AdminSection title="Anthropic model">
        <p className="admin__muted">
          Required while Anthropic is the active provider (e.g. <code>claude-opus-5</code>, <code>claude-sonnet-5</code>
          ). Anthropic keeps no conversation state, so history is replayed from this app on every turn.
        </p>

        <ValueField
          savedValue={config.anthropicModel}
          onSave={saveField(saveAnthropicModel, { configKey: 'anthropicModel', responseKey: 'model' })}
          onLogout={onLogout}
          placeholder="claude-opus-5"
          saveLabel="Save Anthropic model"
        />
      </AdminSection>

      <AdminSection title="OpenRouter API key">
        <p className="admin__muted">
          Stored in the database and never shown again after saving. One key reaches every model OpenRouter serves —
          DeepSeek, Qwen, Llama, Gemini and the rest — and the model below picks which one. Create it at{' '}
          <a className="admin__link" href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">
            openrouter.ai
          </a>
          .
        </p>

        <StatusRow configured={config.openrouterApiKeyConfigured} />

        <SecretField
          placeholder="sk-or-v1-..."
          configuredPlaceholder="Paste a new key to replace it"
          configured={config.openrouterApiKeyConfigured}
          onSave={saveField(saveOpenRouterApiKey, {
            configKey: 'openrouterApiKeyConfigured',
            responseKey: 'apiKeyConfigured',
          })}
          onLogout={onLogout}
          saveLabel="Save OpenRouter key"
        />
      </AdminSection>

      <AdminSection title="OpenRouter model">
        <p className="admin__muted">
          Required while OpenRouter is the active provider. Use the id exactly as OpenRouter lists it, vendor included
          (e.g. <code>deepseek/deepseek-chat</code>, <code>moonshotai/kimi-k2</code>). PR reviews and video ask for a
          JSON schema on every turn, so they need a model that supports structured outputs and keeps calling tools.
          OpenRouter keeps no conversation state, so history is replayed from this app on every turn.
        </p>

        <ValueField
          savedValue={config.openrouterModel}
          onSave={saveField(saveOpenRouterModel, { configKey: 'openrouterModel', responseKey: 'model' })}
          onLogout={onLogout}
          placeholder="deepseek/deepseek-chat"
          saveLabel="Save OpenRouter model"
        />
      </AdminSection>
    </>
  )
}

function ChannelFields({ channel, providerOptions, onSaveProvider, onSaveModel, onLogout }) {
  const { title, name, description } = LLM_CHANNEL_DETAILS[channel.id]

  return (
    <>
      <h3 className="admin__subsection-title">{title}</h3>
      <p className="admin__muted">{description}</p>

      <StatusRow configured={channel.configured} />

      <SelectField
        savedValue={channel.provider}
        options={[{ value: FOLLOW_ACTIVE_PROVIDER, label: 'Same as the active provider' }, ...providerOptions]}
        ariaLabel={`${title} provider`}
        saveLabel={`Save ${name} provider`}
        onSave={onSaveProvider}
        onLogout={onLogout}
      />

      <ValueField
        savedValue={channel.model}
        onSave={onSaveModel}
        onLogout={onLogout}
        placeholder="Same as the provider model below"
        ariaLabel={`${title} model`}
        saveLabel={`Save ${name} model`}
        removable
        removeLabel={`Clear ${name} model`}
      />
    </>
  )
}

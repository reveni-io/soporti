import { getWebSearchConfig, saveWebSearchApiKey, saveWebSearchProvider } from '../../../services/services.js'
import { useAuthedConfig } from '../../../hooks/useAuthedConfig/useAuthedConfig.js'
import AdminSection from '../AdminSection/AdminSection.jsx'
import AdminSectionStatus from '../AdminSectionStatus/AdminSectionStatus.jsx'
import SecretField from '../SecretField/SecretField.jsx'
import SelectField from '../SelectField/SelectField.jsx'
import StatusRow from '../StatusRow/StatusRow.jsx'

const SETUP_STEPS = { tavily: TavilySteps, firecrawl: FirecrawlSteps }
const KEY_PLACEHOLDERS = { tavily: 'tvly-...', firecrawl: 'fc-...' }

export default function AdminWebSearch({ token, onLogout }) {
  const { config, error, patchConfig } = useAuthedConfig(getWebSearchConfig, token, onLogout)

  async function saveProvider(value) {
    const data = await saveWebSearchProvider(token, value)
    patchConfig({ provider: data.provider })
  }

  function saveApiKey(providerId) {
    return async function save(value) {
      const data = await saveWebSearchApiKey(token, { provider: providerId, apiKey: value })
      patchConfig(prev => {
        const providers = prev.providers.map(provider => {
          if (provider.id !== providerId) return provider

          return { ...provider, apiKeyConfigured: data.apiKeyConfigured }
        })

        return { providers }
      })
    }
  }

  if (error || !config) return <AdminSectionStatus title="Web search" error={error} />

  const activeProvider = config.providers.find(provider => provider.id === config.provider)
  const providerOptions = config.providers.map(provider => ({ value: provider.id, label: provider.label }))

  return (
    <>
      <AdminSection title="Web search">
        <p className="admin__muted">
          Lets the assistant search the public web, read public pages and crawl a site, in every conversation. Queries,
          urls and crawl instructions are sent to the provider picked below, so the assistant is told to keep customer
          data out of them. Keys are stored in the database and never shown again after saving.
        </p>

        <StatusRow configured={Boolean(activeProvider?.apiKeyConfigured)} />
      </AdminSection>

      <AdminSection title="Provider">
        <p className="admin__muted">
          The provider every search runs on. Only the active one needs a key — the other keeps whatever you saved for
          it.
        </p>

        <SelectField
          savedValue={config.provider}
          options={providerOptions}
          ariaLabel="Web search provider"
          saveLabel="Save provider"
          onSave={saveProvider}
          onLogout={onLogout}
        />
      </AdminSection>

      {config.providers.map(provider => (
        <ProviderKey key={provider.id} provider={provider} onSave={saveApiKey(provider.id)} onLogout={onLogout} />
      ))}
    </>
  )
}

function ProviderKey({ provider, onSave, onLogout }) {
  const Steps = SETUP_STEPS[provider.id]

  return (
    <AdminSection title={provider.label}>
      <StatusRow configured={provider.apiKeyConfigured} />

      {Steps && <Steps />}

      <SecretField
        placeholder={KEY_PLACEHOLDERS[provider.id]}
        configuredPlaceholder="Paste a new key to replace it"
        configured={provider.apiKeyConfigured}
        onSave={onSave}
        onLogout={onLogout}
        saveLabel={`Save ${provider.label} key`}
      />
    </AdminSection>
  )
}

function TavilySteps() {
  return (
    <ol className="admin__steps">
      <li>
        Sign in at <strong>app.tavily.com</strong> and copy an API key from the dashboard (it starts with{' '}
        <code>tvly-</code>).
      </li>
      <li>
        Every call spends Tavily credits: a basic search costs 1 and an advanced one 2, reading pages costs 1 per 5
        pages, and a crawl adds 1 per 10 pages it maps.
      </li>
      <li>Paste the key below. It is stored write-only and never shown again.</li>
    </ol>
  )
}

function FirecrawlSteps() {
  return (
    <ol className="admin__steps">
      <li>
        Sign in at <strong>firecrawl.dev</strong> and copy an API key from the dashboard (it starts with{' '}
        <code>fc-</code>).
      </li>
      <li>
        Every call spends Firecrawl credits: a search costs 2 per 10 results (plus 1 per result read in advanced depth),
        and every page read or crawled costs 1.
      </li>
      <li>Paste the key below. It is stored write-only and never shown again.</li>
    </ol>
  )
}

import { useAuthedConfig } from '../../../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { getIntegrations } from '../../../../../services/services.js'
import { sourceChoices, toggleSource } from '../../../block-fields.js'
import ChipGroup from '../ChipGroup/ChipGroup.jsx'

export default function SourcesInput({ field, value, token, onLogout, onChange }) {
  const { config, error } = useAuthedConfig(getIntegrations, token, onLogout)

  if (error) return <p className="alert alert--error">{error}</p>
  if (!config) return <p className="block-field__help">Loading your sources…</p>

  const { options, allSources, on } = sourceChoices(config.integrations, value ?? [])

  function handleToggle(source) {
    const next = toggleSource(on, { source, allSources })

    if (next) onChange(next)
  }

  return <ChipGroup label={field.label} options={options} isOn={source => on.includes(source)} onPick={handleToggle} />
}

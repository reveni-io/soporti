import { sourceChoices, toggleSource } from '../../../block-fields.js'
import ChipGroup from '../ChipGroup/ChipGroup.jsx'
import './SourcesInput.css'

export default function SourcesInput({ field, value, sources, onChange }) {
  if (sources.error) return <p className="alert alert--error">{sources.error}</p>
  if (!sources.integrations) return <p className="sources-input__loading">Loading your sources…</p>

  const { options, allSources, on } = sourceChoices(sources.integrations, value ?? [])

  function handleToggle(source) {
    const next = toggleSource(on, { source, allSources })

    if (next) onChange(next)
  }

  function isPicked(source) {
    return on.includes(source)
  }

  return <ChipGroup label={field.label} options={options} isOn={isPicked} onPick={handleToggle} />
}

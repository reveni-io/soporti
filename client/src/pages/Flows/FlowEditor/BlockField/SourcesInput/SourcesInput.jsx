import { useSourceChoices } from '../../hooks/useSourceChoices/useSourceChoices.js'
import ChipGroup from '../ChipGroup/ChipGroup.jsx'
import './SourcesInput.css'

export default function SourcesInput({ field, value, sources, onChange }) {
  const { options, isPicked, handleToggle } = useSourceChoices({ integrations: sources.integrations, value, onChange })

  if (sources.error) return <p className="alert alert--error">{sources.error}</p>
  if (!sources.integrations) return <p className="sources-input__loading">Loading your sources…</p>

  return <ChipGroup label={field.label} options={options} isOn={isPicked} onPick={handleToggle} />
}

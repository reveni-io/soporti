import { sourceChoices, toggleSource } from '../../../block-fields.js'

export function useSourceChoices({ integrations, value, onChange }) {
  const { options, allSources, on } = sourceChoices(integrations ?? [], value ?? [])

  function toggle(source) {
    const next = toggleSource(on, { source, allSources })

    if (next) onChange(next)
  }

  function isPicked(source) {
    return on.includes(source)
  }

  return { options, isPicked, toggle }
}

import { useAuthedConfig } from '../../../../../hooks/useAuthedConfig/useAuthedConfig.js'
import { getBots, getShortcutTeams, getUsableGuards, getZendeskViews } from '../../../../../services/services.js'

const PICKS = {
  view: {
    load: getZendeskViews,
    noun: 'view',
    list: config => config.views.map(view => ({ id: String(view.id), title: view.title })),
  },
  bot: {
    load: getBots,
    noun: 'bot',
    list: config => config.bots.map(bot => ({ id: String(bot.id), title: bot.name })),
  },
  guard: {
    load: getUsableGuards,
    noun: 'guard',
    list: config => config.guards.map(guard => ({ id: guard.id, title: guard.name })),
  },
  team: {
    load: getShortcutTeams,
    noun: 'team',
    list: config => config.teams.map(team => ({ id: team.id, title: team.name })),
  },
}

export default function PickedInput({ field, value, token, onLogout, onChange }) {
  const pick = PICKS[field.kind]
  const { config, error } = useAuthedConfig(pick.load, token, onLogout)

  if (error) return <p className="alert alert--error">{error}</p>
  if (!config) return <p className="block-field__help">Loading your {pick.noun}s…</p>

  const options = pick.list(config)

  function handlePick(event) {
    onChange(options.find(option => option.id === event.target.value))
  }

  return (
    <select className="input" aria-label={field.label} value={value?.id ?? ''} onChange={handlePick}>
      <option value="" disabled>
        Pick a {pick.noun}
      </option>
      {options.map(option => (
        <option key={option.id} value={option.id}>
          {option.title}
        </option>
      ))}
    </select>
  )
}

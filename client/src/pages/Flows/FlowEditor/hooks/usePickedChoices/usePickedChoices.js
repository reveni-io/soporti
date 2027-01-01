import { useEffect } from 'react'
import { FLOW_BOT_FIELD, FLOW_GUARD_FIELD, FLOW_TEAM_FIELD, FLOW_VIEW_FIELD } from '../../../../../constants.js'

const PICKS = {
  [FLOW_VIEW_FIELD]: {
    noun: 'view',
    list: config => config.views.map(view => ({ id: String(view.id), title: view.title })),
  },
  [FLOW_BOT_FIELD]: {
    noun: 'bot',
    list: config => config.bots.map(bot => ({ id: String(bot.id), title: bot.name })),
  },
  [FLOW_GUARD_FIELD]: {
    noun: 'guard',
    list: config => config.guards.map(guard => ({ id: guard.id, title: guard.name })),
  },
  [FLOW_TEAM_FIELD]: {
    noun: 'team',
    list: config => config.teams.map(team => ({ id: team.id, title: team.name })),
  },
}

export function usePickedChoices({ kind, picks, value }) {
  const pick = PICKS[kind]
  const { lists, show } = picks
  const { config, error } = lists[kind] ?? {}
  const options = config ? pick.list(config) : []
  const isGone = Boolean(config && value?.id) && !options.some(option => option.id === value.id)

  useEffect(() => show(kind), [show, kind])

  return { noun: pick.noun, error, isLoading: !config, options, isGone }
}

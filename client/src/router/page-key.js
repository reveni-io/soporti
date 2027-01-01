import { matchPath } from 'react-router-dom'
import { ROUTES } from './constants.js'

const PAGE_GROUPS = [
  {
    key: 'chat',
    patterns: [
      ROUTES.CHAT,
      ROUTES.BOTS,
      ROUTES.BOT,
      ROUTES.BOT_MEMORY,
      ROUTES.BOT_SKILLS,
      ROUTES.BOT_SKILL,
      ROUTES.BOT_ROUTINES,
      ROUTES.BOT_ROUTINE,
      ROUTES.SCHEDULES,
      ROUTES.SCHEDULE,
    ],
  },
  { key: 'analytics', patterns: [ROUTES.ANALYTICS, ROUTES.ANALYTICS_DASHBOARD] },
  { key: 'flows', patterns: [ROUTES.FLOWS, ROUTES.FLOW, ROUTES.FLOW_RUNS, ROUTES.FLOW_ASK] },
  { key: 'admin', patterns: [`${ROUTES.ADMIN}/*`] },
]

function matchesAny(patterns, pathname) {
  return patterns.some(pattern => matchPath(pattern, pathname))
}

export function pageKey(pathname) {
  const group = PAGE_GROUPS.find(candidate => matchesAny(candidate.patterns, pathname))

  return group ? group.key : pathname
}

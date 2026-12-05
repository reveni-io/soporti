import { sql } from 'drizzle-orm'
import { getDb } from './index.js'
import { agentRuns } from './schema.js'

const DATA_TOOLS = ['query_database', 'describe_database_table', 'list_database_tables']
const CODE_TOOLS = ['search_code', 'get_file_contents']
const TICKET_TOOL_PREFIX = 'zendesk_'
const TICKET_TOOL_PATTERN = 'zendesk\\_%'
const DATABASE_QUERY_TOOL = 'query_database'
const CODE_SEARCH_TOOL = 'search_code'
const FALLBACK_PERSONA = 'explorer'
const PERCENT = 100
const MIN_TOP_PERCENT = 1

function inWindow({ from, to, timeZone }) {
  return sql`${agentRuns.createdAt} >= ((${from}::date)::timestamp at time zone ${timeZone})
    and ${agentRuns.createdAt} < ((${to}::date + 1)::timestamp at time zone ${timeZone})`
}

function ownedInWindow(userId, window) {
  return sql`${agentRuns.userId} = ${userId} and ${inWindow(window)}`
}

async function getSummary(userId, window) {
  const { rows } = await getDb().execute(sql`
    with per_user as (
      select ${agentRuns.userId} as "userKey", count(*)::int as "runs"
      from ${agentRuns}
      where ${agentRuns.userId} is not null and ${inWindow(window)}
      group by "userKey"
    ),
    mine as (
      select count(*)::int as "runs",
        count(distinct (${agentRuns.createdAt} at time zone ${window.timeZone})::date)::int as "activeDays"
      from ${agentRuns}
      where ${ownedInWindow(userId, window)}
    )
    select mine."runs", mine."activeDays",
      (select count(*)::int from per_user) as "people",
      (select count(*)::int from per_user where per_user."runs" > mine."runs") as "ahead"
    from mine
  `)

  return rows[0] ?? {}
}

async function getTopChannel(userId, window) {
  const { rows } = await getDb().execute(sql`
    select ${agentRuns.channel} as "channel", count(*)::int as "runs"
    from ${agentRuns}
    where ${ownedInWindow(userId, window)}
    group by ${agentRuns.channel}
    order by "runs" desc
    limit 1
  `)

  return rows[0] ? { channel: rows[0].channel, runs: Number(rows[0].runs) } : null
}

async function getToolCalls(userId, window) {
  const { rows } = await getDb().execute(sql`
    select tool as "tool", count(*)::int as "calls"
    from ${agentRuns} cross join lateral jsonb_array_elements_text(${agentRuns.tools}) as tool
    where ${ownedInWindow(userId, window)}
      and (tool in ${[...DATA_TOOLS, ...CODE_TOOLS]} or tool like ${TICKET_TOOL_PATTERN})
    group by tool
  `)

  return rows.map(row => ({ tool: row.tool, calls: Number(row.calls) }))
}

function sumCalls(calls, matches) {
  return calls.filter(call => matches(call.tool)).reduce((total, call) => total + call.calls, 0)
}

function callsOf(calls, tool) {
  return sumCalls(calls, name => name === tool)
}

function pickPersona(calls) {
  const scores = [
    { persona: 'data', calls: sumCalls(calls, tool => DATA_TOOLS.includes(tool)) },
    { persona: 'code', calls: sumCalls(calls, tool => CODE_TOOLS.includes(tool)) },
    { persona: 'tickets', calls: sumCalls(calls, tool => tool.startsWith(TICKET_TOOL_PREFIX)) },
  ]

  return scores.reduce((best, score) => (score.calls > best.calls ? score : best), {
    persona: FALLBACK_PERSONA,
    calls: 0,
  }).persona
}

function topPercent({ runs, people, ahead }) {
  if (runs === 0 || people === 0) return null

  return Math.max(MIN_TOP_PERCENT, Math.round(((ahead + 1) / people) * PERCENT))
}

export async function getWrappedYear(userId, window) {
  const [summary, topChannel, calls] = await Promise.all([
    getSummary(userId, window),
    getTopChannel(userId, window),
    getToolCalls(userId, window),
  ])

  const counts = {
    runs: Number(summary.runs ?? 0),
    people: Number(summary.people ?? 0),
    ahead: Number(summary.ahead ?? 0),
  }

  return {
    runs: counts.runs,
    activeDays: Number(summary.activeDays ?? 0),
    people: counts.people,
    topPercent: topPercent(counts),
    topChannel,
    databaseQueries: callsOf(calls, DATABASE_QUERY_TOOL),
    codeSearches: callsOf(calls, CODE_SEARCH_TOOL),
    persona: pickPersona(calls),
  }
}

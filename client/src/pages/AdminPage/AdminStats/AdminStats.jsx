import { STATS_RANGE_OPTIONS } from '../../../constants.js'
import ActivityChart from './ActivityChart/ActivityChart.jsx'
import ChannelTable from './ChannelTable/ChannelTable.jsx'
import SetupHealth from './SetupHealth/SetupHealth.jsx'
import ToolsTable from './ToolsTable/ToolsTable.jsx'
import TopUsersTable from './TopUsersTable/TopUsersTable.jsx'
import { useAdminStats } from './hooks/useAdminStats/useAdminStats.js'
import { sourceLabel } from './channels.js'
import { formatCount, formatDuration, formatPercent, formatTokens } from './format.js'
import './AdminStats.css'

export default function AdminStats({ token, onLogout, setupStatus }) {
  const { range, setRange, stats, loading, error } = useAdminStats(token, onLogout)

  return (
    <div className="admin-stats">
      <div className="admin-stats__toolbar">
        <p className="admin__muted admin-stats__intro">
          Web, Slack and MCP conversations, scheduled runs, PR reviews and auto-diagnosed tickets. Token counts start
          when the agent-run tracking was deployed.
        </p>
        <div className="admin-stats__range" role="group" aria-label="Range">
          {STATS_RANGE_OPTIONS.map(option => (
            <button
              key={option.value}
              type="button"
              className="admin-stats__range-option"
              aria-pressed={option.value === range}
              aria-label={option.label}
              title={option.label}
              onClick={() => setRange(option.value)}
            >
              {option.shortLabel}
            </button>
          ))}
        </div>
      </div>

      <StatsContent stats={stats} loading={loading} error={error} setupStatus={setupStatus} />
    </div>
  )
}

function StatsContent({ stats, loading, error, setupStatus }) {
  if (loading) return <p className="admin__muted">Loading...</p>
  if (error) return <p className="alert alert--error">{error}</p>
  if (!stats) return null

  const { runs } = stats

  return (
    <>
      <div className="admin-stats__kpis">
        <StatCard
          isHeadline
          label="Conversations"
          value={formatCount(stats.conversations)}
          hint={describeSources(stats.conversationsBySource)}
        />
        <StatCard isHeadline label="Agent runs" value={formatCount(runs?.runs)} hint={describeFailures(runs)} />
        <StatCard
          isHeadline
          label="Response time"
          value={formatDuration(runs?.p50DurationMs)}
          hint={`p95 ${formatDuration(runs?.p95DurationMs)}`}
        />
        <StatCard isHeadline label="Active users" value={formatCount(stats.activeUsers)} />
      </div>

      <div className="admin-stats__row">
        <Panel title="Conversations over time" isWide>
          <ActivityChart activity={stats.activity} />
        </Panel>
        <SetupHealth setupStatus={setupStatus} />
      </div>

      <div className="admin-stats__row">
        <Panel title="More numbers" isWide>
          <div className="admin-stats__cards">
            <StatCard
              label="Messages"
              value={formatCount(stats.messages)}
              hint={`${formatCount(stats.userMessages)} asked`}
            />
            <StatCard label="PRs reviewed" value={formatCount(stats.reviewedPullRequests)} />
            <StatCard label="Tickets diagnosed" value={formatCount(stats.diagnosedTickets)} />
            <StatCard label="MCP queries" value={formatCount(stats.mcpQueries)} />
            <StatCard label="LLM requests" value={formatCount(runs?.requests)} />
            <StatCard label="Input tokens" value={formatTokens(runs?.inputTokens)} />
            <StatCard label="Output tokens" value={formatTokens(runs?.outputTokens)} />
            <StatCard
              label="Cache read"
              value={formatTokens(runs?.cachedInputTokens)}
              hint={`${formatPercent(runs?.cachedInputTokens, runs?.inputTokens)} of input`}
            />
            <StatCard label="Cache write" value={formatTokens(runs?.cacheWriteTokens)} />
          </div>
        </Panel>
        <Panel title="Most used tools">
          <ToolsTable tools={stats.tools} />
        </Panel>
      </div>

      <Panel title="By channel">
        <ChannelTable rows={stats.byChannel} />
      </Panel>

      <Panel title="Top users">
        <TopUsersTable rows={stats.topUsers} />
      </Panel>
    </>
  )
}

function Panel({ title, isWide = false, children }) {
  return (
    <section className={`card admin-stats__panel${isWide ? ' admin-stats__panel--wide' : ''}`}>
      <h2 className="admin-stats__panel-title">{title}</h2>
      {children}
    </section>
  )
}

function StatCard({ label, value, hint, isHeadline = false }) {
  return (
    <div className={`admin-stats__card${isHeadline ? ' admin-stats__card--headline' : ''}`}>
      <span className="admin-stats__card-label">{label}</span>
      <span className="admin-stats__card-value">{value}</span>
      {hint && <span className="admin-stats__card-hint">{hint}</span>}
    </div>
  )
}

function describeSources(bySource) {
  return (bySource ?? []).map(entry => `${formatCount(entry.conversations)} ${sourceLabel(entry.source)}`).join(' · ')
}

function describeFailures(runs) {
  if (!runs) return undefined

  return runs.failedRuns > 0 ? `${formatCount(runs.failedRuns)} failed` : 'none failed'
}

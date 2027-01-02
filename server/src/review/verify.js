import config from '../config.js'
import {
  AGENT_CHANNEL_PR_REVIEW_VERIFY,
  REVIEW_BLOCKING_SEVERITIES,
  REVIEW_DROP_DUPLICATE,
  REVIEW_DROP_OVER_LIMIT,
  REVIEW_DROP_REJECTED,
  REVIEW_SEVERITIES,
  REVIEW_VERIFIER_FOCUSES,
} from '../constants.js'
import { buildDiffTools, runReviewAgent } from './agent.js'
import { selectPassTools } from './pass-tools.js'
import { fenced, inline } from './context.js'
import { buildVerifierTask } from './prompt.js'
import { mapWithLeader } from './concurrency.js'
import { redactSecrets } from './output-guard.js'

const VERIFIED_SEVERITIES = new Set(['critical', 'major', 'minor'])
const DROPPED_VERDICTS = new Set(['refuted', 'pre_existing'])
const DUPLICATE_VERDICT = 'duplicate'
const KEEP_BALLOT = 'keep'
const DROP_BALLOT = 'drop'
const UNCHECKED_BALLOT = 'unchecked'
const CONFIRMED = 'confirmed'
const RAISED = 'raised'
const DOWNGRADED = 'downgraded'
const DROPPED = 'dropped'
const UNVERIFIED = 'unverified'
const SKIPPED = 'skipped'
const NIT = 'nit'
const CLUSTER_LINE_GAP = 3
const MAX_VERIFIED_CLUSTERS = 30
const MAX_VERIFIER_TURNS = 15
const VERIFIER_VOTES = REVIEW_VERIFIER_FOCUSES.length
const MAX_PARALLEL_CLUSTERS = 4
const MAX_PARALLEL_VERIFICATIONS = MAX_PARALLEL_CLUSTERS * VERIFIER_VOTES
const VERIFICATION_TIMEOUT_MS = 5 * 60_000

export async function verifyFindings(candidates, { logger = console, ...options }) {
  const scope = { ...options, logger }
  const nits = candidates.filter(finding => !VERIFIED_SEVERITIES.has(finding.severity))
  const entries = candidates
    .filter(finding => VERIFIED_SEVERITIES.has(finding.severity))
    .map((finding, index) => ({ id: `F${index + 1}`, finding }))
  const clusters = clusterEntries(entries).sort(compareClusters)
  const verifiedClusters = clusters.slice(0, MAX_VERIFIED_CLUSTERS)
  const skipped = skipOverflow(clusters.slice(MAX_VERIFIED_CLUSTERS).flat(), logger)

  const runs = verifiedClusters.flatMap(cluster => REVIEW_VERIFIER_FOCUSES.map(focus => ({ cluster, focus })))

  scope.progress?.planChecks(runs.length)

  const verdicts = await mapWithLeader(runs, MAX_PARALLEL_VERIFICATIONS, (run, onAnswerStart) =>
    runVerifier(run, scope, onAnswerStart)
  )
  const verified = verifiedClusters.flatMap((cluster, index) =>
    decideCluster(cluster, verdicts.slice(index * VERIFIER_VOTES, (index + 1) * VERIFIER_VOTES), logger)
  )
  const outcomes = [...verified, ...skipped]
  const countOutcome = outcome => outcomes.filter(result => result.outcome === outcome).length

  return {
    findings: [...outcomes.map(result => result.finding).filter(Boolean), ...nits],
    outcomes: [...outcomes, ...nits.map(finding => unvoted(finding, { finding, outcome: NIT }))],
    stats: {
      proposed: entries.length,
      confirmed: countOutcome(CONFIRMED),
      raised: countOutcome(RAISED),
      downgraded: countOutcome(DOWNGRADED),
      dropped: countOutcome(DROPPED),
      unverified: countOutcome(UNVERIFIED),
      skipped: countOutcome(SKIPPED),
      unanimous: outcomes.filter(result => result.unanimous === true).length,
      split: outcomes.filter(result => result.unanimous === false).length,
    },
  }
}

function skipOverflow(entries, logger) {
  const blocking = entries.filter(({ finding }) => REVIEW_BLOCKING_SEVERITIES.has(finding.severity))
  const minors = entries.filter(({ finding }) => !REVIEW_BLOCKING_SEVERITIES.has(finding.severity))
  const overLimit = `over the limit of ${MAX_VERIFIED_CLUSTERS} clusters`

  if (blocking.length > 0) {
    logger.warn(
      `[review] Skipped the verification of ${describeEntries(blocking)}: ${overLimit}; posting them unverified`
    )
  }
  if (minors.length > 0) {
    logger.warn(`[review] Skipped the verification of ${describeEntries(minors)}: ${overLimit}; dropping them`)
  }

  return [
    ...blocking.map(({ finding }) => unvoted(finding, { finding, outcome: UNVERIFIED })),
    ...minors.map(({ finding }) => {
      return unvoted(finding, { finding: null, outcome: SKIPPED, dropReason: REVIEW_DROP_OVER_LIMIT })
    }),
  ]
}

function unvoted(proposed, { finding, outcome, dropReason = null }) {
  return { proposed, finding, outcome, unanimous: null, votes: [], dropReason }
}

function clusterEntries(entries) {
  const byPath = new Map()
  for (const entry of entries) byPath.set(entry.finding.path, [...(byPath.get(entry.finding.path) ?? []), entry])

  return [...byPath.values()].flatMap(clusterPath)
}

function clusterPath(entries) {
  const unanchored = entries.filter(({ finding }) => !Number.isInteger(finding.line))
  const anchored = entries
    .filter(({ finding }) => Number.isInteger(finding.line))
    .sort((a, b) => lineRange(a.finding).start - lineRange(b.finding).start)
  const clusters = []
  let clusterEnd = null

  for (const entry of anchored) {
    const { start, end } = lineRange(entry.finding)
    if (clusterEnd === null || start - clusterEnd > CLUSTER_LINE_GAP) {
      clusters.push([entry])
      clusterEnd = end
      continue
    }

    clusters.at(-1).push(entry)
    clusterEnd = Math.max(clusterEnd, end)
  }

  return unanchored.length > 0 ? [unanchored, ...clusters] : clusters
}

function lineRange({ startLine, line }) {
  return { start: Number.isInteger(startLine) && startLine < line ? startLine : line, end: line }
}

function compareClusters(a, b) {
  return mostSevereRank(a) - mostSevereRank(b)
}

function mostSevereRank(cluster) {
  return Math.min(...cluster.map(({ finding }) => REVIEW_SEVERITIES.indexOf(finding.severity)))
}

async function runVerifier({ cluster, focus }, scope, onAnswerStart) {
  scope.signal?.throwIfAborted()

  try {
    const { output } = await runVerifierAgent({ cluster, focus }, scope, onAnswerStart)
    return new Map(output.verdicts.map(verdict => [verdict.id, verdict]))
  } catch (err) {
    if (scope.signal?.aborted) throw err

    scope.logger.warn(`[review] The ${focus} verifier could not verify ${describeEntries(cluster)} (${err.message})`)
    return new Map()
  } finally {
    scope.progress?.checkDone()
  }
}

function runVerifierAgent({ cluster, focus }, scope, onAnswerStart) {
  const { trigger, files, sharedContext, changes = null, rootPath = null, diffBaseSha = null, toolkit } = scope
  const diff = buildDiffTools({ files, changes, rootPath, diffBaseSha })

  return runReviewAgent({
    name: `Soporti Review Verifier (${focus})`,
    repoFullName: trigger.repoFullName,
    tools: selectPassTools(toolkit, diff.tools),
    sharedContext,
    task: buildVerifierTask(cluster.map(renderEntry), focus),
    channel: AGENT_CHANNEL_PR_REVIEW_VERIFY,
    subject: `${trigger.repoFullName}#${trigger.prNumber}`,
    maxTurns: Math.min(MAX_VERIFIER_TURNS, config.review.maxTurns),
    signal: AbortSignal.any([scope.signal, AbortSignal.timeout(VERIFICATION_TIMEOUT_MS)].filter(Boolean)),
    onAnswerStart,
    onUsage: scope.progress?.addUsage,
    logger: scope.logger,
  })
}

function renderEntry({ id, finding }) {
  const quoted = [`**${inline(finding.title)}**`, '', ...finding.body.split('\n')].map(line => `> ${line}`).join('\n')
  const facts = [
    `- Path: \`${inline(finding.path)}\``,
    `- Lines: ${describeLines(finding)}`,
    `- Severity: ${finding.severity}`,
    `- Category: ${finding.category}`,
  ]

  return [
    `### ${id} — proposed by the ${finding.lens} pass`,
    facts.join('\n'),
    `Title and body, as the finder wrote them:\n\n${quoted}`,
    renderSuggestion(finding),
  ].join('\n\n')
}

function describeLines(finding) {
  if (!Number.isInteger(finding.line)) return 'none (concerns something outside the diff)'

  const { start, end } = lineRange(finding)

  return start === end ? `${end}` : `${start}-${end}`
}

function renderSuggestion(finding) {
  if (typeof finding.suggestion !== 'string' || finding.suggestion.trim() === '') return 'Suggestion: none'

  return `Suggestion, replacing lines ${describeLines(finding)}:\n\n${fenced(finding.suggestion)}`
}

function decideCluster(cluster, verdictsByVerifier, logger) {
  const decisions = new Map(cluster.map(({ id }) => [id, tallyVotes(collectVotes(verdictsByVerifier, id))]))
  const kept = keepFindings(cluster, decisions)

  return cluster.map(entry => describeOutcome(entry, decisions.get(entry.id), kept.get(entry.id) ?? null, logger))
}

function collectVotes(verdictsByVerifier, id) {
  return verdictsByVerifier
    .map((verdicts, index) => withFocus(verdicts.get(id), REVIEW_VERIFIER_FOCUSES[index]))
    .filter(Boolean)
}

function withFocus(verdict, focus) {
  return verdict && { ...verdict, focus }
}

function tallyVotes(verdicts) {
  if (verdicts.length === 0) return null

  const ballots = groupBallots(verdicts)
  const [ballot, winners] = [...ballots].find(([, group]) => hasMajority(group.length, verdicts.length)) ?? [null, []]
  const duplicateOf = ballot === DUPLICATE_VERDICT ? mostCommon(winners.map(verdict => verdict.duplicateOf)) : null

  return { ballot, winners, duplicateOf, verdicts, unanimous: ballots.size === 1 }
}

function groupBallots(verdicts) {
  const ballots = new Map()
  for (const verdict of verdicts) ballots.set(ballotOf(verdict), [...(ballots.get(ballotOf(verdict)) ?? []), verdict])

  return ballots
}

function ballotOf({ verdict, checked }) {
  if (DROPPED_VERDICTS.has(verdict)) return DROP_BALLOT
  if (verdict === DUPLICATE_VERDICT) return DUPLICATE_VERDICT

  return checked ? KEEP_BALLOT : UNCHECKED_BALLOT
}

function hasMajority(votes, voters) {
  return votes > voters / 2
}

function mostCommon(values) {
  const counts = new Map()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)

  return [...counts].reduce((best, entry) => (entry[1] > best[1] ? entry : best))[0]
}

function keepFindings(cluster, decisions) {
  const clusterIds = new Set(cluster.map(({ id }) => id))
  const kept = new Map()

  for (const { id, finding } of cluster) {
    const decision = decisions.get(id)
    if (!decision) kept.set(id, finding)
    else if (isBacked(decision)) kept.set(id, applyVotes(finding, decision.winners))
  }

  for (const { id } of cluster) {
    const targetId = decisions.get(id)?.duplicateOf ? findDuplicateTarget(id, decisions, clusterIds) : null
    if (!targetId) continue

    const target = kept.get(targetId)
    if (!target && decisions.get(targetId).ballot !== DROP_BALLOT) continue

    const duplicate = kept.get(id)
    kept.delete(id)
    if (target) kept.set(targetId, { ...target, severity: higherSeverity(target.severity, duplicate.severity) })
  }

  return kept
}

function isBacked({ ballot }) {
  return ballot === KEEP_BALLOT || ballot === DUPLICATE_VERDICT
}

function applyVotes(finding, winners) {
  const severity = medianSeverity(winners)
  const evidence = winners.find(verdict => verdict.severity === severity).evidence.trim()
  const suggestionValid = hasMajority(winners.filter(verdict => verdict.suggestionValid).length, winners.length)

  return {
    ...finding,
    severity,
    suggestion: suggestionValid ? finding.suggestion : null,
    evidence: evidence || null,
  }
}

function medianSeverity(verdicts) {
  const ranked = verdicts.map(verdict => verdict.severity).sort((a, b) => severityRank(a) - severityRank(b))

  return ranked[Math.floor(ranked.length / 2)]
}

function findDuplicateTarget(id, decisions, clusterIds) {
  const visited = new Set([id])
  let current = decisions.get(id).duplicateOf

  while (clusterIds.has(current) && !visited.has(current)) {
    if (decisions.get(current)?.ballot !== DUPLICATE_VERDICT) return current

    visited.add(current)
    current = decisions.get(current).duplicateOf
  }

  return null
}

function describeOutcome({ finding }, decision, kept, logger) {
  const summary = describeFinding(finding)

  if (!decision) {
    logger.warn(`[review] No verifier gave a verdict for ${summary}; keeping it as proposed`)
    return unvoted(finding, { finding, outcome: UNVERIFIED })
  }

  const voted = { proposed: finding, unanimous: decision.unanimous, votes: decision.verdicts, dropReason: null }

  if (!kept) {
    logger.log(`[review] Dropped ${summary}: ${describeDrop(decision)}`)
    return { ...voted, finding: null, outcome: DROPPED, dropReason: dropReasonOf(decision) }
  }

  if (kept.severity === finding.severity) return { ...voted, finding: kept, outcome: CONFIRMED }

  const isRaised = severityRank(kept.severity) < severityRank(finding.severity)
  logger.log(
    `[review] ${isRaised ? 'Raised' : 'Downgraded'} ${summary} to ${kept.severity} by ${describeVotes(decision)} (${describeEvidence(kept)})`
  )
  return { ...voted, finding: kept, outcome: isRaised ? RAISED : DOWNGRADED }
}

function dropReasonOf({ ballot }) {
  return ballot === DUPLICATE_VERDICT ? REVIEW_DROP_DUPLICATE : REVIEW_DROP_REJECTED
}

function describeDrop(decision) {
  const listed = decision.verdicts.map(describeBallot).join(', ')
  if (!isDecided(decision)) return `no majority backs it (${listed})`

  return `${decision.winners[0].verdict} by ${describeVotes(decision)} (${describeEvidence(decision.winners[0])})`
}

function isDecided({ ballot }) {
  return ballot === DROP_BALLOT || ballot === DUPLICATE_VERDICT
}

function describeBallot(verdict) {
  return ballotOf(verdict) === UNCHECKED_BALLOT ? `${verdict.verdict} unchecked` : verdict.verdict
}

function describeVotes({ winners, verdicts }) {
  return `${winners.length} of ${verdicts.length} verifiers`
}

function describeEvidence({ evidence }) {
  return redactSecrets(inline(evidence ?? ''))
}

function severityRank(severity) {
  return REVIEW_SEVERITIES.indexOf(severity)
}

function higherSeverity(a, b) {
  return severityRank(a) <= severityRank(b) ? a : b
}

function describeEntries(entries) {
  return entries.map(({ finding }) => describeFinding(finding)).join(', ')
}

function describeFinding(finding) {
  return `the ${finding.severity} finding at ${inline(finding.path)}${finding.line ? `:${finding.line}` : ''}`
}

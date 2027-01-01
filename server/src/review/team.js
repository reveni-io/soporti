import config from '../config.js'
import {
  AGENT_CHANNEL_PR_REVIEW,
  REVIEW_OVERVIEW_PASS,
  REVIEW_PASS_COMPLETED,
  REVIEW_PASS_FAILED,
  REVIEW_STANDARDS_PASS,
} from '../constants.js'
import { buildDiffTools, runReviewAgent } from './agent.js'
import { selectPassTools } from './pass-tools.js'
import { buildStandardsInput, inline } from './context.js'
import { buildFinderTask, buildOverviewTask, buildStandardsTask } from './prompt.js'
import { standardsForFile } from './standards.js'
import { mapWithLeader } from './concurrency.js'

const MAX_PARALLEL_PASSES = 4
const SHARD_CHANGED_LINES = 1500
const MAX_CORRECTNESS_SHARDS = 4
const NO_OVERVIEW_ERROR = 'The overview agent returned no overview.'
const UNREAD_DIFF_ERROR = 'The standards agent did not read the entire assigned diff.'

export async function runReviewTeam({ logger = console, ...options }) {
  const passes = planPasses(options).map((pass, position) => ({ ...pass, position }))
  const scope = { ...options, logger }

  scope.progress?.planPasses(passes.map(describePlannedPass))

  const results = await mapWithLeader(passes, MAX_PARALLEL_PASSES, (pass, onStart) => trackPass(pass, scope, onStart))
  const finders = results.filter(result => result.lens !== REVIEW_OVERVIEW_PASS)
  if (finders.every(result => result.status === REVIEW_PASS_FAILED)) throw finders[0].error

  const [overview] = results
  const completed = results.filter(result => result.status === REVIEW_PASS_COMPLETED)

  return {
    overview: overview.status === REVIEW_PASS_COMPLETED ? overview.output : null,
    candidates: completed.flatMap(collectFindings),
    passes: results.map(describePass),
    reviewedPaths: new Set(completed.flatMap(result => [...result.reviewedPaths])),
  }
}

function describePass({ lens, path, status, wrappedUp = false, standardsPaths = [], unreadStandards = [], output }) {
  const pass = { lens, status, wrappedUp, note: output?.note ?? null }

  return path ? { ...pass, path, standardsPaths, unreadStandards } : pass
}

function planPasses({ files, standards, spec }) {
  const reviewable = files.filter(file => !file.generated && !file.empty)
  const passes = [overviewPass(), ...correctnessPasses(reviewable), finderPass('security')]
  if (spec.stories.some(entry => entry.story || entry.epic)) passes.push(finderPass('spec', { withDataTools: true }))

  for (const file of reviewable) {
    const applicable = standardsForFile(standards, file.filename)
    if (!applicable.documents.length && !applicable.notInlined.length) continue

    passes.push({
      ...finderPass(REVIEW_STANDARDS_PASS, { task: buildStandardsTask(file.filename) }),
      label: `${REVIEW_STANDARDS_PASS} (${inline(file.filename)})`,
      file,
      standards: applicable,
    })
  }

  return passes
}

function overviewPass() {
  return {
    lens: REVIEW_OVERVIEW_PASS,
    label: REVIEW_OVERVIEW_PASS,
    name: 'Soporti Review Overview',
    task: buildOverviewTask(),
    grants: { withOverviewTools: true },
    readOutput: readOverview,
  }
}

function finderPass(lens, { withDataTools = false, task = buildFinderTask(lens) } = {}) {
  return {
    lens,
    label: lens,
    name: `Soporti Review Finder (${lens})`,
    task,
    grants: { withDataTools },
    readOutput: readFindings,
  }
}

function readOverview({ overview }) {
  if (!overview) throw new Error(NO_OVERVIEW_ERROR)

  return overview
}

function readFindings({ findings, note }) {
  return { findings, note }
}

function correctnessPasses(files) {
  const shards = sumChangedLines(files) > SHARD_CHANGED_LINES ? splitIntoShards(files) : []
  if (shards.length < 2) return [finderPass('correctness', { withDataTools: true })]

  return shards.map((shard, index) => {
    const task = buildFinderTask('correctness', {
      index: index + 1,
      count: shards.length,
      focusFiles: shard.map(file => inline(file.filename)),
    })

    return {
      ...finderPass('correctness', { withDataTools: true, task }),
      label: `correctness (shard ${index + 1} of ${shards.length})`,
      shard: { part: index + 1, parts: shards.length, paths: shard.map(file => file.filename) },
    }
  })
}

function splitIntoShards(files) {
  const total = sumChangedLines(files)
  const count = Math.min(MAX_CORRECTNESS_SHARDS, Math.ceil(total / SHARD_CHANGED_LINES))
  const shards = Array.from({ length: count }, () => [])
  let assigned = 0

  for (const file of files) {
    const lines = changedLines(file)
    const index = Math.min(count - 1, Math.floor(((assigned + lines / 2) * count) / total))
    shards[index].push(file)
    assigned += lines
  }

  return shards.filter(shard => shard.length > 0)
}

function sumChangedLines(files) {
  return files.reduce((sum, file) => sum + changedLines(file), 0)
}

function changedLines(file) {
  return (file.additions ?? 0) + (file.deletions ?? 0)
}

async function trackPass(pass, scope, onAnswerStart) {
  const endPass = scope.progress?.startPass(pass.position)
  const result = await runPass(pass, scope, onAnswerStart)

  endPass?.({ status: result.status, proposed: countProposed(result) })

  return result
}

function describePlannedPass({ lens, shard, file }) {
  const paths = file ? [file.filename] : (shard?.paths ?? null)

  return { lens, part: shard?.part ?? null, parts: shard?.parts ?? null, paths }
}

function countProposed(result) {
  if (result.lens === REVIEW_OVERVIEW_PASS || result.status !== REVIEW_PASS_COMPLETED) return null

  return collectFindings(result).length
}

async function runPass(pass, scope, onAnswerStart) {
  const { trigger, rootPath, diffBaseSha, toolkit, signal, logger } = scope
  const subject = `${trigger.repoFullName}#${trigger.prNumber}`
  const identity = { lens: pass.lens, path: pass.file?.filename }

  signal?.throwIfAborted()

  try {
    const { files, sharedContext, changes } = pass.file
      ? buildStandardsInput({ ...scope, file: pass.file, standards: pass.standards })
      : scope
    const diff = buildDiffTools({ files, changes, rootPath, diffBaseSha, inlinedPaths: sharedContext.inlinedPaths })
    const { output, wrappedUp, unreadStandards } = await runReviewAgent({
      name: pass.name,
      repoFullName: trigger.repoFullName,
      tools: selectPassTools(toolkit, diff.tools, pass.grants),
      sharedContext,
      standards: pass.standards,
      task: pass.task,
      channel: AGENT_CHANNEL_PR_REVIEW,
      subject,
      maxTurns: config.review.maxTurns,
      signal,
      onAnswerStart,
      onUsage: scope.progress?.addUsage,
      logger,
    })
    if (pass.file && !wrappedUp && !diff.reviewedPaths.has(pass.file.filename)) throw new Error(UNREAD_DIFF_ERROR)

    const passOutput = pass.readOutput(output)
    if (wrappedUp) logger.warn(`[review] The ${pass.label} pass wrapped up at the turn limit on ${subject}`)

    return {
      ...identity,
      status: REVIEW_PASS_COMPLETED,
      wrappedUp,
      standardsPaths: listStandardsPaths(pass.standards),
      unreadStandards,
      output: passOutput,
      reviewedPaths: diff.reviewedPaths,
    }
  } catch (err) {
    if (signal?.aborted) throw err

    logger.warn(`[review] The ${pass.label} pass failed on ${subject} (${err.message}); continuing without it`)
    return { ...identity, status: REVIEW_PASS_FAILED, error: err }
  }
}

function listStandardsPaths(standards) {
  if (!standards) return []

  return [...standards.documents, ...standards.notInlined].map(document => document.path)
}

function collectFindings({ lens, path, output }) {
  if (lens === REVIEW_OVERVIEW_PASS) return []

  return output.findings
    .filter(finding => !path || (finding.path === path && finding.category === REVIEW_STANDARDS_PASS))
    .map(finding => ({ ...finding, lens }))
}

import { Agent, MaxTurnsExceededError } from '@openai/agents'
import { defineTool } from '../agent/define-tool.js'
import { z } from 'zod'
import {
  getDirectoryContents,
  getFileContents,
  searchCode,
  findFiles,
  gitLogFile,
  gitBlame,
  getDirectoryContentsAt,
  getFileContentsAt,
  searchCodeAt,
  findFilesAt,
  gitLogFileAt,
  gitBlameAt,
  gitDiffAt,
  pageLines,
} from '../repo-pool/index.js'
import * as shortcut from '../shortcut/client.js'
import * as sentry from '../sentry/client.js'
import * as postgres from '../postgres/client.js'
import * as betterstack from '../betterstack/client.js'
import {
  getShortcutStoryTool,
  getShortcutEpicTool,
  searchShortcutStoriesTool,
  getSentryIssueTool,
  searchSentryIssuesTool,
  POSTGRES_TOOLS,
  BETTERSTACK_TOOLS,
} from '../agent/tools.js'
import { cacheBreakpoint, resolveModelForAgent } from '../llm/model.js'
import { traceAgentRun, trackAgentRun } from '../agent/run-tracking.js'
import { runStreamed } from '../agent/run-streamed.js'
import {
  LLM_CHANNEL_REVIEW,
  DEFAULT_CONTEXT_LINES,
  DEFAULT_FILE_LINES,
  DEFAULT_FIND_RESULTS,
  MAX_FILE_LINES,
  MAX_FIND_RESULTS,
  MAX_SEARCH_QUERY_CHARS,
  MAX_SEARCH_RESULTS,
  REVIEW_SEVERITIES,
  REVIEW_TURN_LIMIT_ERROR,
  AGENT_RUN_TRACING,
  TOOL_NOT_FOUND_BEHAVIOR,
} from '../constants.js'
import { renderNumberedPatch } from './diff.js'
import { buildReviewInstructions, buildTurnLimitMessage } from './prompt.js'

const DEFAULT_DIFF_LINES = 1000
const OUTSIDE_PR_ERROR =
  'This path is not one of the files changed by this PR. Use a path from the "Files changed" list.'
const NO_DIFF_ERROR =
  'GitHub returned no patch for this file and there is no checkout of the PR head to diff it locally, so its diff cannot be read.'
const NOT_CHANGED_SINCE_ERROR =
  'This file did not change since your last review. Its full diff is inlined in the message or readable with get_file_diff.'
const NO_PATCH_SINCE_ERROR =
  'GitHub returned no patch for the changes to this file since your last review. Use its full diff instead: inlined in the message or readable with get_file_diff.'
const NO_OUTPUT_ERROR = 'The agent produced no output: the run most likely hit its turn limit.'
const WRAP_UP_TURNS = 1

const findingSchema = z.object({
  path: z.string(),
  startLine: z.number().int().nullable(),
  line: z.number().int().nullable(),
  severity: z.enum(['critical', 'major', 'minor', 'nit']),
  category: z.enum(['bug', 'security', 'performance', 'maintainability', 'tests', 'standards', 'spec']),
  title: z.string(),
  body: z.string(),
  suggestion: z.string().nullable(),
  fixPrompt: z.string(),
})

const testsSchema = z.object({
  suites: z.array(z.object({ file: z.string(), verifies: z.string() })),
  untested: z.array(z.string()),
  concerns: z.array(z.string()),
})

const splitSchema = z.object({
  worthSplitting: z.boolean(),
  reason: z.string(),
  parts: z.array(
    z.object({
      title: z.string(),
      cohorts: z.array(z.string()),
      files: z.array(z.string()),
      summary: z.string(),
      dependsOn: z.array(z.number().int()),
    })
  ),
})

const overviewSchema = z.object({
  walkthrough: z.string(),
  changes: z.array(z.object({ label: z.string(), files: z.array(z.string()), summary: z.string() })),
  effort: z.number().int(),
  reviewMinutes: z.number().int(),
  diagram: z.string().nullable(),
  tests: testsSchema.nullable(),
  split: splitSchema.nullable(),
  previousFindings: z.string().nullable(),
  fixedThreads: z.array(z.string()),
  verdict: z.enum(['comment', 'approve']),
})

const verdictSchema = z.object({
  id: z.string(),
  verdict: z.enum(['confirmed', 'downgraded', 'refuted', 'pre_existing', 'duplicate']),
  severity: z.enum(REVIEW_SEVERITIES),
  checked: z.boolean(),
  duplicateOf: z.string().nullable(),
  suggestionValid: z.boolean(),
  evidence: z.string(),
})

const reviewOutputSchema = z.object({
  overview: overviewSchema.nullable(),
  findings: z.array(findingSchema),
  note: z.string(),
  verdicts: z.array(verdictSchema),
})

export function buildRepoTools(repoFullName, rootPath = null) {
  const ops = {
    getDirectoryContents: p => (rootPath ? getDirectoryContentsAt(rootPath, p) : getDirectoryContents(repoFullName, p)),
    getFileContents: (p, o) => (rootPath ? getFileContentsAt(rootPath, p, o) : getFileContents(repoFullName, p, o)),
    searchCode: (q, o) => (rootPath ? searchCodeAt(rootPath, q, o) : searchCode(repoFullName, q, o)),
    findFiles: (p, o) => (rootPath ? findFilesAt(rootPath, p, o) : findFiles(repoFullName, p, o)),
    gitLogFile: (p, o) => (rootPath ? gitLogFileAt(rootPath, p, o) : gitLogFile(repoFullName, p, o)),
    gitBlame: (p, o) => (rootPath ? gitBlameAt(rootPath, p, o) : gitBlame(repoFullName, p, o)),
  }

  return [
    defineTool({
      name: 'get_directory_contents',
      description: 'List files and subdirectories at a given path inside the repository. Use empty path for root.',
      parameters: z.object({ path: z.string().default('') }),
      execute: async input => JSON.stringify(await ops.getDirectoryContents(input.path)),
    }),
    defineTool({
      name: 'get_file_contents',
      description: `Read the contents of a file. Prefer a targeted window over a whole file: pass centerLine (a diff hunk line, a search_code match, a stacktrace frame) to get that line with contextLines on each side. Without centerLine it returns up to \`limit\` lines from \`offset\`, defaulting to the first ${DEFAULT_FILE_LINES}. The response includes totalLines, truncated and nextOffset to page when more is genuinely needed.`,
      parameters: z.object({
        path: z.string(),
        centerLine: z.number().int().min(0).nullable().default(null),
        contextLines: z.number().int().min(0).max(MAX_FILE_LINES).default(DEFAULT_CONTEXT_LINES),
        offset: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(MAX_FILE_LINES).default(DEFAULT_FILE_LINES),
      }),
      execute: async (input, runContext) => {
        const page = await ops.getFileContents(input.path, {
          offset: input.offset,
          limit: input.limit,
          centerLine: input.centerLine,
          contextLines: input.contextLines,
        })
        runContext?.context?.onFilePage?.(page)

        return JSON.stringify(page)
      },
    }),
    defineTool({
      name: 'search_code',
      description: `Search the repository code. Returns matching {path, line, snippet} entries. Supports literal or regex search, case-insensitive matching, and a path glob filter: a file-name glob ("*.js") matches at any depth, and a leading directory ("src/api/**/*.js", "src/api/") limits the search to it. The query is at most ${MAX_SEARCH_QUERY_CHARS} characters; split a longer one, such as a long alternation, into several searches.`,
      parameters: z.object({
        query: z.string(),
        pathGlob: z.string().default(''),
        caseInsensitive: z.boolean().default(false),
        regex: z.boolean().default(false),
        maxResults: z.number().int().min(1).max(MAX_SEARCH_RESULTS).default(MAX_SEARCH_RESULTS),
      }),
      execute: async input =>
        JSON.stringify(
          await ops.searchCode(input.query, {
            pathGlob: input.pathGlob,
            caseInsensitive: input.caseInsensitive,
            regex: input.regex,
            maxResults: input.maxResults,
          })
        ),
    }),
    defineTool({
      name: 'find_files',
      description:
        'Find files by name or path pattern (shell wildcards, e.g. "auth.js", "src/*/index.ts") without reading their content.',
      parameters: z.object({
        pattern: z.string(),
        maxResults: z.number().int().min(1).max(MAX_FIND_RESULTS).default(DEFAULT_FIND_RESULTS),
      }),
      execute: async input => JSON.stringify(await ops.findFiles(input.pattern, { maxResults: input.maxResults })),
    }),
    defineTool({
      name: 'git_log_file',
      description:
        'Recent git history of a file: hash, author, date and subject of the last N commits that touched it.',
      parameters: z.object({
        path: z.string(),
        limit: z.number().int().min(1).max(100).default(20),
      }),
      execute: async input => JSON.stringify(await ops.gitLogFile(input.path, { limit: input.limit })),
    }),
    defineTool({
      name: 'git_blame',
      description: 'Blame a file (optionally a line range) to see who last touched each line and when.',
      parameters: z.object({
        path: z.string(),
        startLine: z.number().int().min(1).default(1),
        endLine: z.number().int().min(1).nullable().default(null),
      }),
      execute: async input =>
        JSON.stringify(await ops.gitBlame(input.path, { startLine: input.startLine, endLine: input.endLine })),
    }),
  ]
}

function trackPages() {
  const servedLines = new Map()

  return function hasServedAll(page, start = 0) {
    if (page.cutLineChars) return false

    const served = servedLines.get(page.path) ?? new Set()
    for (let line = Math.max(start, page.offset); line < page.offset + page.lineCount; line++) served.add(line)

    servedLines.set(page.path, served)

    return served.size + start >= page.totalLines
  }
}

function trackStandards(standards) {
  const pending = new Map()
  const hasServedAll = trackPages()

  for (const doc of standards?.notInlined ?? []) pending.set(doc.path, 0)
  for (const doc of standards?.documents ?? []) {
    if (doc.truncated && !doc.linkedFrom) pending.set(doc.path, doc.nextOffset ?? 0)
  }

  function onFilePage(page) {
    if (pending.has(page.path) && hasServedAll(page, pending.get(page.path))) pending.delete(page.path)
  }

  return { pending, onFilePage }
}

export function buildDiffTools({ files, changes = null, rootPath = null, diffBaseSha = null, inlinedPaths = [] }) {
  const prFiles = new Map(files.map(file => [file.filename, file]))
  const filesChangedSince = new Map((changes?.files ?? []).map(file => [file.filename, file]))
  const numberedDiffs = new Map()
  const hasServedAll = trackPages()
  const reviewedPaths = new Set(inlinedPaths)

  async function loadPrDiff(file) {
    if (typeof file.patch === 'string') return file.patch
    if (!rootPath || !diffBaseSha) return null

    return gitDiffAt(rootPath, file.filename, { baseSha: diffBaseSha })
  }

  async function loadNumberedDiff(file) {
    if (!numberedDiffs.has(file.filename)) {
      const diff = await loadPrDiff(file)
      numberedDiffs.set(file.filename, diff === null ? null : renderNumberedPatch(diff))
    }

    return numberedDiffs.get(file.filename)
  }

  const tools = [
    defineTool({
      name: 'get_file_diff',
      description: `Read the unified diff of one file changed by this PR. Every line starts with its RIGHT-side (new file) line number, the number to cite in findings; removed lines have none. Only paths from the "Files changed" list are accepted. Returns up to \`limit\` lines from \`offset\` (default ${DEFAULT_DIFF_LINES}); when the response is truncated, call again with nextOffset — a diff that was not inlined in the message counts as reviewed only once all of it was returned. Call it for several files in the same turn.`,
      parameters: diffPageParameters(),
      execute: async input => {
        const file = prFiles.get(input.path)
        if (!file) return JSON.stringify({ error: OUTSIDE_PR_ERROR })

        const diff = await loadNumberedDiff(file)
        if (diff === null) return JSON.stringify({ error: NO_DIFF_ERROR })

        const page = pageDiff(input, diff)
        if (hasServedAll(page)) reviewedPaths.add(page.path)

        return JSON.stringify(page)
      },
    }),
  ]

  if (changes?.status === 'incremental') {
    tools.push(
      defineTool({
        name: 'get_diff_since_last_review',
        description:
          'Read what changed in one file between the commit of your last review and the current head, numbered like get_file_diff. Only paths from the "Changed since your last review" section are accepted. Pages like get_file_diff. It does not replace the full diff: a file counts as reviewed only once its full diff was inlined in the message or read with get_file_diff.',
        parameters: diffPageParameters(),
        execute: async input => {
          const file = filesChangedSince.get(input.path)
          if (!file) return JSON.stringify({ error: NOT_CHANGED_SINCE_ERROR })
          if (typeof file.patch !== 'string') return JSON.stringify({ error: NO_PATCH_SINCE_ERROR })

          return JSON.stringify(pageDiff(input, renderNumberedPatch(file.patch)))
        },
      })
    )
  }

  return { tools, reviewedPaths }
}

function diffPageParameters() {
  return z.object({
    path: z.string(),
    offset: z.number().int().min(0).default(0),
    limit: z.number().int().min(1).max(MAX_FILE_LINES).default(DEFAULT_DIFF_LINES),
  })
}

function pageDiff({ path, offset, limit }, diff) {
  return { path, ...pageLines(diff.split('\n'), { offset, limit }, 'Diff') }
}

export async function buildDataTools() {
  const [shortcutConfigured, sentryConfigured, postgresConfigured, betterstackConfigured] = await Promise.all([
    shortcut.isConfigured(),
    sentry.isConfigured(),
    postgres.isConfigured(),
    betterstack.isConfigured(),
  ])
  return [
    ...(shortcutConfigured ? [getShortcutStoryTool, getShortcutEpicTool, searchShortcutStoriesTool] : []),
    ...(sentryConfigured ? [getSentryIssueTool, searchSentryIssuesTool] : []),
    ...(postgresConfigured ? POSTGRES_TOOLS : []),
    ...(betterstackConfigured ? BETTERSTACK_TOOLS : []),
  ]
}

export async function buildReviewToolkit({ repoFullName, rootPath = null, overviewTools = [] }) {
  return { repoTools: buildRepoTools(repoFullName, rootPath), dataTools: await buildDataTools(), overviewTools }
}

export function buildInput({ sharedContext, task }, breakpoint) {
  const content = [{ type: 'input_text', text: sharedContext.text, ...breakpoint }]
  if (sharedContext.fileText) content.push({ type: 'input_text', text: sharedContext.fileText })
  content.push({ type: 'input_text', text: task })

  return [{ role: 'user', content }]
}

export async function runReviewAgent({
  name,
  repoFullName,
  tools,
  sharedContext,
  standards = null,
  task,
  channel,
  subject,
  maxTurns,
  signal,
  onAnswerStart = null,
  logger = console,
}) {
  const [{ model, modelSettings, finalAnswerModelSettings }, breakpoint] = await Promise.all([
    resolveModelForAgent({ channel: LLM_CHANNEL_REVIEW }),
    cacheBreakpoint({ channel: LLM_CHANNEL_REVIEW }),
  ])
  const instructions = buildReviewInstructions(repoFullName)
  const agent = new Agent({ name, model, instructions, tools, outputType: reviewOutputSchema, modelSettings })
  const input = buildInput({ sharedContext, task }, breakpoint)
  const { pending, onFilePage } = trackStandards(standards)
  let wrappedUp = false

  function failureReason(runResult) {
    return runResult?.finalOutput ? null : NO_OUTPUT_ERROR
  }

  async function wrapUp({ context, runData }) {
    try {
      const result = await runStreamed(
        agent.clone({ modelSettings: finalAnswerModelSettings }),
        [...runData.history, { role: 'user', content: buildTurnLimitMessage(maxTurns) }],
        {
          context,
          maxTurns: WRAP_UP_TURNS,
          signal,
          toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
          tracing: AGENT_RUN_TRACING,
        }
      )
      wrappedUp = true

      return { finalOutput: result.finalOutput }
    } catch (err) {
      if (signal?.aborted) throw err

      logger.warn(`[review] ${name} could not wrap up at the turn limit on ${subject} (${err.message})`)
      return undefined
    }
  }

  function runAgent() {
    return runStreamed(agent, input, {
      context: pending.size ? { onFilePage } : undefined,
      maxTurns,
      signal,
      toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
      tracing: AGENT_RUN_TRACING,
      errorHandlers: { maxTurns: wrapUp },
      onAnswerStart,
    })
  }

  try {
    const trace = { sessionId: subject, question: `${name} on ${subject}` }
    const { result } = await trackAgentRun({ channel, subject, failureReason }, () => traceAgentRun(trace, runAgent))

    return { output: result.finalOutput, wrappedUp, unreadStandards: [...pending.keys()] }
  } catch (err) {
    if (err instanceof MaxTurnsExceededError) throw turnLimitError(maxTurns, err)
    throw err
  }
}

function turnLimitError(maxTurns, cause) {
  const err = new Error(`The run hit the turn limit of ${maxTurns} turns.`, { cause })
  err.code = REVIEW_TURN_LIMIT_ERROR
  err.maxTurns = maxTurns

  return err
}

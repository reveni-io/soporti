import { z } from 'zod'
import { Agent } from '@openai/agents'
import { resolveModelForAgent } from '../llm/model.js'
import { runStreamed } from '../agent/run-streamed.js'
import { traceAgentRun, trackAgentRun } from '../agent/run-tracking.js'
import { listRepos } from '../github/client.js'
import { getGithubToken } from '../github/settings.js'
import { getVideoModelSelection, isVideoConfigured } from './settings.js'
import { parseDuration, parsePath } from './brief.js'
import { BRIEF_SUGGESTION_INSTRUCTIONS, buildBriefSuggestionPrompt } from './brief-suggestion-prompt.js'
import { findIdeaSource, resolveIdeaSource } from './idea-source.js'
import { isStorySource } from './story.js'
import {
  AGENT_CHANNEL_VIDEO_BRIEF,
  AGENT_RUN_TRACING,
  MAX_VIDEO_REPOS,
  TOOL_NOT_FOUND_BEHAVIOR,
  VIDEO_BRIEF_CHOICES,
} from '../constants.js'

const AGENT_NAME = 'Video brief'
const SUGGESTION_MAX_TURNS = 1
const SUGGESTION_TIMEOUT_MS = 20_000
const SUGGESTION_EFFORT = 'low'
const MAX_PROMPT_REPOS = 300
const MAX_DESCRIPTION_LENGTH = 200
const NOT_SAID = ''
const NO_OUTPUT_ERROR = 'The video model returned no brief.'
const NO_ANSWER = { suggestion: null, source: null, sourceError: null }
const SOURCE_LOOKUP_ERROR = 'Soporti could not open that link right now. Try again in a moment.'

const SUGGESTION_SCHEMA = z.object({
  repos: z.array(z.string()),
  candidates: z.array(z.string()),
  path: z.string(),
  audience: z.enum([NOT_SAID, ...VIDEO_BRIEF_CHOICES.audience]),
  language: z.enum([NOT_SAID, ...VIDEO_BRIEF_CHOICES.language]),
  format: z.enum([NOT_SAID, ...VIDEO_BRIEF_CHOICES.format]),
  pace: z.enum([NOT_SAID, ...VIDEO_BRIEF_CHOICES.pace]),
  durationSeconds: z.number().int(),
})

function toPromptRepo(repo) {
  return { fullName: repo.fullName, description: repo.description.slice(0, MAX_DESCRIPTION_LENGTH) }
}

function pickRepos(names, available) {
  const repos = names.map(name => available.get(name.trim().toLowerCase())).filter(Boolean)

  return [...new Set(repos)].slice(0, MAX_VIDEO_REPOS)
}

function parseRepoChoice(output, repos) {
  const available = new Map(repos.map(repo => [repo.fullName.toLowerCase(), repo.fullName]))
  const candidates = pickRepos(output.candidates, available)

  if (candidates.length > 1) return { repos: [], candidates }

  return { repos: pickRepos([...output.repos, ...candidates], available), candidates: [] }
}

function parseChoices(output) {
  const fields = Object.keys(VIDEO_BRIEF_CHOICES).filter(field => VIDEO_BRIEF_CHOICES[field].includes(output[field]))

  return Object.fromEntries(fields.map(field => [field, output[field]]))
}

function parseOptionalFields(output) {
  const fields = parseChoices(output)
  const path = parsePath(output.path)
  const durationSeconds = parseDuration(output.durationSeconds)

  if (path.value) fields.path = path.value
  if (durationSeconds.value) fields.durationSeconds = durationSeconds.value

  return fields
}

function parseSuggestion(output, repos) {
  const { repos: picked, candidates } = parseRepoChoice(output, repos)
  const fields = parseOptionalFields(output)

  if (picked.length > 0) fields.repos = picked

  return { fields, candidates }
}

function describeMissingOutput(runResult) {
  return runResult?.finalOutput ? null : NO_OUTPUT_ERROR
}

async function runSuggestionAgent(idea, repos, { userId, signal, cancelSignal, story }) {
  const selection = await getVideoModelSelection()
  const { model, modelSettings } = await resolveModelForAgent({ ...selection, effort: SUGGESTION_EFFORT })
  const agent = new Agent({
    name: AGENT_NAME,
    model,
    instructions: BRIEF_SUGGESTION_INSTRUCTIONS,
    outputType: SUGGESTION_SCHEMA,
    modelSettings,
  })
  const input = buildBriefSuggestionPrompt(idea, repos.slice(0, MAX_PROMPT_REPOS).map(toPromptRepo), { story })

  const tracking = {
    channel: AGENT_CHANNEL_VIDEO_BRIEF,
    userId,
    signal: cancelSignal,
    failureReason: describeMissingOutput,
  }
  const trace = { userId, question: idea, effort: SUGGESTION_EFFORT }

  const { result } = await trackAgentRun(tracking, () => {
    return traceAgentRun(trace, () => {
      return runStreamed(agent, input, {
        maxTurns: SUGGESTION_MAX_TURNS,
        signal,
        toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
        tracing: AGENT_RUN_TRACING,
      })
    })
  })

  return result.finalOutput
}

async function deduce(idea, repos, { isConfigured, userId, signal, cancelSignal, story }) {
  if (!isConfigured || signal.aborted) return null

  try {
    const output = await runSuggestionAgent(idea, repos, { userId, signal, cancelSignal, story })

    return output ? parseSuggestion(output, repos) : null
  } catch (err) {
    if (!signal.aborted) console.error('[videos] Failed to deduce a video brief:', err)

    return null
  }
}

async function resolveSource(found, repos, { signal, cancelSignal }) {
  if (!found) return null

  const names = repos.map(repo => repo.fullName)

  try {
    return await resolveIdeaSource(found, names, { signal })
  } catch (err) {
    if (!cancelSignal.aborted) console.error('[videos] Failed to open the link of an idea:', err.message)

    return { error: SOURCE_LOOKUP_ERROR }
  }
}

function toCard({ value, title, branch, toolName }) {
  if (isStorySource(value)) return { ...value, title, toolName }

  return { ...value, title, branch }
}

function withSourceRepo(suggestion, repo) {
  const repos = [repo, ...(suggestion.fields.repos ?? []).filter(name => name !== repo)].slice(0, MAX_VIDEO_REPOS)

  return { fields: { ...suggestion.fields, repos }, candidates: [] }
}

function toAnswer(suggestion, source) {
  if (!source) return { ...NO_ANSWER, suggestion }
  if (source.error) return { ...NO_ANSWER, suggestion, sourceError: source.error }

  const { repo } = source.value

  return {
    ...NO_ANSWER,
    suggestion: suggestion && repo ? withSourceRepo(suggestion, repo) : suggestion,
    source: toCard(source),
  }
}

async function listReposWithin(signal, { found }) {
  try {
    return await listRepos({ signal })
  } catch (err) {
    if (signal.aborted) return null
    if (!found) throw err

    console.error('[videos] Failed to list the repos to open the link of an idea:', err.message)

    return null
  }
}

function unlistedAnswer(found) {
  return found ? { ...NO_ANSWER, sourceError: SOURCE_LOOKUP_ERROR } : NO_ANSWER
}

function withinTimeLimit(signal) {
  return AbortSignal.any([signal, AbortSignal.timeout(SUGGESTION_TIMEOUT_MS)])
}

function sourceBesideDeduction(found, { idea, repos, isConfigured, userId, signal, limited }) {
  return Promise.all([
    resolveSource(found, repos, { signal: limited, cancelSignal: signal }),
    deduce(idea, repos, { isConfigured, userId, signal: limited, cancelSignal: signal, story: null }),
  ])
}

async function storyThenDeduction(found, { idea, repos, isConfigured, userId, signal, limited }) {
  const source = await resolveSource(found, repos, { signal: limited, cancelSignal: signal })
  const suggestion = await deduce(idea, repos, {
    isConfigured,
    userId,
    signal: withinTimeLimit(signal),
    cancelSignal: signal,
    story: source.story ?? null,
  })

  return [source, suggestion]
}

export async function suggestBrief(idea, { userId, signal }) {
  const [found, isConfigured] = await Promise.all([findIdeaSource(idea), isVideoConfigured()])

  if (!isConfigured && !found) return NO_ANSWER

  const limited = withinTimeLimit(signal)
  const repos = await listReposWithin(limited, { found })

  if (!repos) return unlistedAnswer(found)

  const context = { idea, repos, isConfigured, userId, signal, limited }
  const [source, suggestion] = isStorySource(found)
    ? await storyThenDeduction(found, context)
    : await sourceBesideDeduction(found, context)

  return toAnswer(suggestion, source)
}

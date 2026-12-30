import { z } from 'zod'
import { Agent } from '@openai/agents'
import { resolveModelForAgent } from '../llm/model.js'
import { runStreamed } from '../agent/run-streamed.js'
import { trackAgentRun } from '../agent/run-tracking.js'
import { listRepos } from '../github/client.js'
import { getVideoModelSelection, isVideoConfigured } from './settings.js'
import { CHOICE_FIELDS, MAX_REPOS, parseDuration, parsePath } from './brief.js'
import { BRIEF_SUGGESTION_INSTRUCTIONS, buildBriefSuggestionPrompt } from './brief-suggestion-prompt.js'
import { AGENT_CHANNEL_VIDEO_BRIEF, AGENT_RUN_TRACING, TOOL_NOT_FOUND_BEHAVIOR } from '../constants.js'

const AGENT_NAME = 'Video brief'
const SUGGESTION_MAX_TURNS = 1
const SUGGESTION_TIMEOUT_MS = 20_000
const SUGGESTION_EFFORT = 'low'
const MAX_PROMPT_REPOS = 300
const MAX_DESCRIPTION_LENGTH = 200
const NOT_SAID = ''

const SUGGESTION_SCHEMA = z.object({
  repos: z.array(z.string()),
  candidates: z.array(z.string()),
  path: z.string(),
  audience: z.enum([NOT_SAID, ...CHOICE_FIELDS.audience]),
  language: z.enum([NOT_SAID, ...CHOICE_FIELDS.language]),
  format: z.enum([NOT_SAID, ...CHOICE_FIELDS.format]),
  pace: z.enum([NOT_SAID, ...CHOICE_FIELDS.pace]),
  durationSeconds: z.number().int(),
})

function toPromptRepo(repo) {
  return { fullName: repo.fullName, description: repo.description.slice(0, MAX_DESCRIPTION_LENGTH) }
}

function pickRepos(names, available) {
  const repos = names.map(name => available.get(name.trim().toLowerCase())).filter(Boolean)

  return [...new Set(repos)].slice(0, MAX_REPOS)
}

function parseRepoChoice(output, repos) {
  const available = new Map(repos.map(repo => [repo.fullName.toLowerCase(), repo.fullName]))
  const candidates = pickRepos(output.candidates, available)
  if (candidates.length > 1) return { repos: [], candidates }

  return { repos: pickRepos([...output.repos, ...candidates], available), candidates: [] }
}

function parseChoices(output) {
  const fields = Object.keys(CHOICE_FIELDS).filter(field => CHOICE_FIELDS[field].includes(output[field]))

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

async function runSuggestionAgent(idea, repos, { userId, signal }) {
  const selection = await getVideoModelSelection()
  const { model, modelSettings } = await resolveModelForAgent({ ...selection, effort: SUGGESTION_EFFORT })
  const agent = new Agent({
    name: AGENT_NAME,
    model,
    instructions: BRIEF_SUGGESTION_INSTRUCTIONS,
    outputType: SUGGESTION_SCHEMA,
    modelSettings,
  })
  const input = buildBriefSuggestionPrompt(idea, repos.slice(0, MAX_PROMPT_REPOS).map(toPromptRepo))

  const { result } = await trackAgentRun({ channel: AGENT_CHANNEL_VIDEO_BRIEF, userId }, () => {
    return runStreamed(agent, input, {
      maxTurns: SUGGESTION_MAX_TURNS,
      signal,
      toolNotFoundBehavior: TOOL_NOT_FOUND_BEHAVIOR,
      tracing: AGENT_RUN_TRACING,
    })
  })

  return result.finalOutput
}

export async function suggestBrief(idea, { userId, signal }) {
  if (!(await isVideoConfigured())) return null

  const limited = AbortSignal.any([signal, AbortSignal.timeout(SUGGESTION_TIMEOUT_MS)])

  try {
    const repos = await listRepos()
    const output = await runSuggestionAgent(idea, repos, { userId, signal: limited })

    return output ? parseSuggestion(output, repos) : null
  } catch (err) {
    if (limited.aborted) return null

    throw err
  }
}
